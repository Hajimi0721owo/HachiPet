using System;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading.Tasks;

#if SELFTEST
[assembly: System.Reflection.AssemblyDescription("HachiPet.SelfTest.Only")]
#else
[assembly: System.Reflection.AssemblyDescription("HachiPet.Desktop.App")]
#endif

namespace HachiPet
{
    // Only fixed categories and numeric error codes cross the diagnostic boundary.
    internal enum Failure { Startup, Profile, UI, Timeout, Runtime, Browser, Routing, Exercise }

    internal static class Diagnostic
    {
        internal static string Error(Failure stage, Exception error)
        {
            string category = error == null ? "state" :
                error is UnauthorizedAccessException ? "access" :
                error is IOException ? "io" :
                error is ArgumentException ? "argument" :
                error is COMException ? "com" : "unexpected";
            int code = error == null ? 0 : error.HResult;
            return stage + " " + category + " 0x" + code.ToString("X8", CultureInfo.InvariantCulture);
        }

        internal static string VersionNumber(string text)
        {
            Version version;
            return Version.TryParse(text, out version) ? version.ToString() : "unknown";
        }

        internal static string Hit(bool? own, bool? transparent)
        {
            string owner = !own.HasValue ? "unknown" : own.Value ? "self" : "other";
            string pass = !transparent.HasValue ? "unknown" : transparent.Value ? "yes" : "no";
            return "hit owner=" + owner + " transparent=" + pass;
        }

        internal static string Routing(string action, string layer)
        {
            switch (action)
            {
                case "style-failed": case "first": case "exit": case "repair": break;
                default: action = "unknown"; break;
            }
            if (layer != "mouse" && layer != "browser" && layer != "display") layer = "unknown";
            return action + " layer=" + layer;
        }
    }

    // Unselected sources, user preferences and explicit test results never live here.
    internal sealed class SessionPaths
    {
        internal readonly string WebViewRoot;
        private readonly string root, owner;
        private readonly TaskCompletionSource<bool> released = new TaskCompletionSource<bool>();
        private bool browserStarted, finished;
        internal bool Isolated { get { return root != null; } }
        internal bool Waiting { get { return Isolated && browserStarted && !released.Task.IsCompleted; } }
        internal Task Released { get { return released.Task; } }

        private SessionPaths(string webView, string run, string marker)
        {
            WebViewRoot = webView;
            root = run;
            owner = marker;
        }

        internal void StartingBrowser() { browserStarted = true; }
        internal void BrowserExited() { released.TrySetResult(true); }

        internal static string LocalProfile
        {
            get
            {
                string folder = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
                if (String.IsNullOrEmpty(folder)) throw new IOException();
                return Path.Combine(folder, "HachiPetCommunity", "profile");
            }
        }

        internal static SessionPaths Select(bool selfTest, string mode)
        {
            return Create(selfTest, mode, AppDomain.CurrentDomain.BaseDirectory, LocalProfile,
                selfTest || mode == "1" ? Path.GetTempPath() : null);
        }

        internal static SessionPaths Create(bool selfTest, string mode, string app, string normal, string temp)
        {
            if (!selfTest && !String.IsNullOrEmpty(mode) && mode != "0" && mode != "1")
                throw new ArgumentException();
            if (!selfTest && mode != "1") return new SessionPaths(normal, null, null);

            // A bad TEMP must never select the install tree or the real profile.
            RequireLocal(temp);
            CheckChain(temp);
            string run = Path.Combine(Path.GetFullPath(temp), "HachiPet-Test-" + Guid.NewGuid().ToString("N"));
            RejectProtected(run, app, normal);
            string marker = Guid.NewGuid().ToString("N");
            string webView = Path.Combine(run, "webview2");
            if (Directory.Exists(run) || File.Exists(run)) throw new IOException();
            // Windows Directory.CreateDirectory also succeeds for a pre-existing path.
            if (Path.DirectorySeparatorChar == '\\')
            {
                if (!CreateDirectoryW(run, IntPtr.Zero)) throw new IOException();
            }
            else Directory.CreateDirectory(run);
            CheckChain(run);
            if (Directory.GetFileSystemEntries(run).Length != 0) throw new IOException();
            using (var file = new FileStream(Path.Combine(run, ".owner"), FileMode.CreateNew, FileAccess.Write))
            using (var writer = new StreamWriter(file)) writer.Write(marker);
            var selected = new SessionPaths(webView, run, marker);
            try
            {
                Directory.CreateDirectory(webView);
                CheckChain(webView);
                if (Directory.GetFileSystemEntries(webView).Length != 0) throw new IOException();
                return selected;
            }
            catch
            {
                selected.TryCleanup();
                throw;
            }
        }

        // Fail before WebView navigation if policy, redirection or private mode disagrees.
        internal void VerifyFolder(string actual)
        {
            if (!Same(actual, WebViewRoot)) throw new InvalidOperationException();
            if (Isolated) CheckChain(actual);
        }

        internal void VerifyPrivate(bool enabled)
        {
            if (Isolated && !enabled) throw new InvalidOperationException();
        }

        private static string Canonical(string path)
        {
            return Path.GetFullPath(path).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
        }

        internal static bool Same(string a, string b)
        {
            return !String.IsNullOrEmpty(a) && !String.IsNullOrEmpty(b) &&
                String.Equals(Canonical(a), Canonical(b), StringComparison.OrdinalIgnoreCase);
        }

        internal static bool Under(string path, string parent)
        {
            return Same(path, parent) || Canonical(path).StartsWith(
                Canonical(parent) + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase);
        }

        [DllImport("kernel32.dll", ExactSpelling = true, CharSet = CharSet.Unicode)]
        private static extern bool CreateDirectoryW(string path, IntPtr attributes);

        private static void RequireLocal(string path)
        {
            if (String.IsNullOrWhiteSpace(path) || !Path.IsPathRooted(path)) throw new IOException();
            if (Path.DirectorySeparatorChar == '\\')
            {
                string drive = Path.GetPathRoot(path);
                if (drive.Length != 3 || drive[1] != ':' || new DriveInfo(drive).DriveType != DriveType.Fixed)
                    throw new IOException();
            }
        }

        private static void RejectProtected(string path, string app, string normal)
        {
            var bin = new DirectoryInfo(app);
            if (bin.Parent != null && String.Equals(bin.Parent.Name, "build", StringComparison.OrdinalIgnoreCase))
                app = bin.Parent.FullName;
            if (Under(path, app) || Under(path, normal)) throw new IOException();
        }

        private static FileAttributes Plain(string path)
        {
            FileAttributes flags = File.GetAttributes(path);
            if ((flags & FileAttributes.ReparsePoint) != 0) throw new IOException();
            return flags;
        }

        private static void CheckChain(string path)
        {
            for (var dir = new DirectoryInfo(path); dir != null; dir = dir.Parent)
                if ((Plain(dir.FullName) & FileAttributes.Directory) == 0) throw new IOException();
        }

        internal static string PrepareResults(string path, string app, string normal)
        {
            string output = Path.GetFullPath(path);
            RequireLocal(output);
            RejectProtected(output, app, normal);
            var parent = Directory.GetParent(output);
            if (parent == null) throw new IOException();
            CheckChain(parent.FullName);
            Directory.CreateDirectory(output);
            CheckChain(output);
            if (Directory.GetFileSystemEntries(output).Length != 0) throw new IOException();
            using (var file = new FileStream(Path.Combine(output, "selftest.txt"), FileMode.CreateNew))
            using (var writer = new StreamWriter(file)) writer.WriteLine("Starting HachiPet");
            return output;
        }

        private void CheckOwner()
        {
            CheckChain(root);
            string token = Path.Combine(root, ".owner");
            Plain(token);
            if (new FileInfo(token).Length > 64 || File.ReadAllText(token) != owner) throw new IOException();
            foreach (string item in Directory.GetFileSystemEntries(root))
                if (!Same(item, token) && !Same(item, WebViewRoot)) throw new IOException();
        }

        // Inspect before deletion, never follow a link. Revalidate on each descent.
        // Only this launch's owned WebView subtree may be cleaned. No sweeping old runs.
        private static void Walk(string directory, int depth, bool remove)
        {
            if (depth > 48) throw new IOException();
            CheckChain(directory);
            foreach (string child in Directory.GetFileSystemEntries(directory))
            {
                if ((Plain(child) & FileAttributes.Directory) != 0) Walk(child, depth + 1, remove);
                else if (remove) File.Delete(child);
            }
            if (remove) Directory.Delete(directory, false);
        }

        internal bool TryCleanup()
        {
            if (!Isolated || finished) return true;
            if (Waiting) return false;
            try
            {
                CheckOwner();
                Walk(WebViewRoot, 0, false);
                CheckOwner();
                Walk(WebViewRoot, 0, true);
                CheckOwner();
                File.Delete(Path.Combine(root, ".owner"));
                Directory.Delete(root, false);
                finished = true;
                return true;
            }
            catch (IOException) { return false; }
            catch (UnauthorizedAccessException) { return false; }
            catch (System.Security.SecurityException) { return false; }
            catch (ArgumentException) { return false; }
            catch (NotSupportedException) { return false; }
        }
    }
}
