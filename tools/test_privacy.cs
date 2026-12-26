// Run against synthetic files only. No WebView2, UI, preferences or Agent installation.
using System;
using System.IO;
using System.Runtime.InteropServices;

namespace HachiPet
{
    internal static class TestPrivacy
    {
        private static int count;

        [DllImport("libc", EntryPoint = "symlink")]
        private static extern int Symlink(string target, string path);

        private static void Check(string label, bool passed)
        {
            if (!passed) throw new InvalidOperationException();
            count++;
            Console.WriteLine("OK " + label);
        }

        private static bool Rejected(Action action)
        {
            try { action(); }
            catch (IOException) { return true; }
            catch (InvalidOperationException) { return true; }
            catch (ArgumentException) { return true; }
            return false;
        }

        private static int Main(string[] args)
        {
            if (args.Length != 1) return 2;
            try
            {
                string root = Path.Combine(Path.GetFullPath(args[0]), Guid.NewGuid().ToString("N"));
                if (Directory.Exists(root)) return 2;
                string app = Directory.CreateDirectory(Path.Combine(root, "build", "app")).FullName;
                string normal = Directory.CreateDirectory(Path.Combine(root, "profile")).FullName;
                string temp = Directory.CreateDirectory(Path.Combine(root, "temp")).FullName;
                string pref = Path.Combine(normal, "settings");
                File.WriteAllText(pref, "keep");
                var regular = SessionPaths.Create(false, null, app, normal, null);
                Check("normal profile unchanged", !regular.Isolated && regular.WebViewRoot == normal &&
                    regular.TryCleanup() && File.ReadAllText(pref) == "keep");
                Check("bad mode rejected", Rejected(() => SessionPaths.Create(false, "yes", app, normal, temp)));
                Check("bad temp rejected", Rejected(() => SessionPaths.Create(false, "1", app, normal, app)) &&
                    Rejected(() => SessionPaths.Create(true, null, app, normal, normal)) &&
                    Rejected(() => SessionPaths.Create(true, null, app, normal, Path.Combine(root, "missing"))));
                string output = SessionPaths.PrepareResults(Path.Combine(root, "shots"), app, normal);
                Check("explicit empty results only", Rejected(() => SessionPaths.PrepareResults(output, app, normal)) &&
                    Rejected(() => SessionPaths.PrepareResults(Path.Combine(app, "shots"), app, normal)) &&
                    Rejected(() => SessionPaths.PrepareResults(Path.Combine(normal, "shots"), app, normal)));
                var manual = SessionPaths.Create(false, "1", app, normal, temp);
                var automated = SessionPaths.Create(true, "0", app, normal, temp);
                Check("fresh isolated roots", manual.Isolated && automated.Isolated &&
                    manual.WebViewRoot != automated.WebViewRoot &&
                    SessionPaths.Under(manual.WebViewRoot, temp) && SessionPaths.Under(automated.WebViewRoot, temp) &&
                    Directory.GetFileSystemEntries(manual.WebViewRoot).Length == 0 &&
                    Directory.GetFileSystemEntries(automated.WebViewRoot).Length == 0);
                manual.VerifyPrivate(true);
                manual.VerifyFolder(manual.WebViewRoot);
                Check("policy and private mode mismatch rejected", Rejected(() => manual.VerifyFolder(normal)) &&
                    Rejected(() => automated.VerifyPrivate(false)) && Rejected(() => manual.VerifyPrivate(false)));
                string cache = Directory.CreateDirectory(Path.Combine(manual.WebViewRoot, "Default", "Cache")).FullName;
                File.WriteAllText(Path.Combine(cache, "data"), "synthetic");
                manual.StartingBrowser();
                Check("wait for release", manual.Waiting && !manual.TryCleanup() && Directory.Exists(cache));
                manual.BrowserExited();
                Check("only released run removed", manual.TryCleanup() && manual.TryCleanup() &&
                    !Directory.Exists(Path.GetDirectoryName(manual.WebViewRoot)) &&
                    Directory.Exists(automated.WebViewRoot) && File.ReadAllText(pref) == "keep" &&
                    File.Exists(Path.Combine(output, "selftest.txt")));
                string container = Path.GetDirectoryName(automated.WebViewRoot);
                string foreign = Path.Combine(container, "unrelated");
                File.WriteAllText(foreign, "keep");
                Check("foreign sibling retained", !automated.TryCleanup() && File.ReadAllText(foreign) == "keep");
                File.Delete(foreign);
                File.WriteAllText(Path.Combine(container, ".owner"), "changed");
                Check("owner mismatch retained", !automated.TryCleanup() && Directory.Exists(automated.WebViewRoot));
                if (Path.DirectorySeparatorChar == '/')
                {
                    var linked = SessionPaths.Create(true, null, app, normal, temp);
                    string link = Path.Combine(linked.WebViewRoot, "linked");
                    string marker = Path.Combine(linked.WebViewRoot, "before");
                    File.WriteAllText(marker, "keep");
                    Check("link preflight, target and sibling retained", Symlink(normal, link) == 0 &&
                        !linked.TryCleanup() && File.Exists(marker) && File.ReadAllText(pref) == "keep" &&
                        Rejected(() => SessionPaths.Create(false, "1", app, normal, link)));
                }
                Check("app empty, preferences preserved", Directory.GetFileSystemEntries(app).Length == 0 &&
                    File.ReadAllText(pref) == "keep");
                string secret = "private-process-name" + pref;
                var failure = new IOException(secret, new Exception(secret));
                Check("exception text and names omitted", Diagnostic.Error(Failure.Exercise, failure) ==
                    "Exercise io 0x" + failure.HResult.ToString("X8") &&
                    Diagnostic.Hit(false, true) == "hit owner=other transparent=yes" &&
                    Diagnostic.Routing(secret, secret) == "unknown layer=unknown" &&
                    Diagnostic.VersionNumber(secret) == "unknown" &&
                    Diagnostic.VersionNumber("1.2.3.4") == "1.2.3.4");
                return 0;
            }
            catch (Exception error)
            {
                Console.Error.WriteLine("FAIL check " + (count + 1) + " " + Diagnostic.Error(Failure.Exercise, error));
                return 1;
            }
        }
    }
}
