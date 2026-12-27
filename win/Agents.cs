using System;
using System.Collections.Generic;
using System.Web.Script.Serialization;

namespace HachiPet
{
    internal enum Source { Codex, Claude, Ant, Dsh }

    internal enum Consent { Once, Remember, All }

    internal interface IRequestMemory
    {
        bool Contains(Source source);
        bool Change(Source source, bool remember);
    }

    // Only normal interactive builds call this store. No project, session or "all" preference.
    internal sealed class RequestMemory : IRequestMemory
    {
        private const string Key = @"Software\HachiPetCommunity\OnDemand3";

        public bool Contains(Source source)
        {
            try
            {
                using (var key = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(Key))
                    return key != null && object.Equals(key.GetValue(source.ToString()), 1);
            }
            catch (Exception) { return false; }
        }

        public bool Change(Source source, bool remember)
        {
            try
            {
                using (var key = Microsoft.Win32.Registry.CurrentUser.CreateSubKey(Key))
                {
                    if (key == null) return false;
                    string name = source.ToString();
                    if (remember) key.SetValue(name, 1, Microsoft.Win32.RegistryValueKind.DWord);
                    else key.DeleteValue(name, false);
                    return object.Equals(key.GetValue(name), remember ? (object)1 : null);
                }
            }
            catch (Exception) { return false; }
        }
    }

    internal sealed class AgentRun
    {
        public string id { get; set; }
        public string who { get; set; }
        public double start { get; set; }
        public bool? working { get; set; }
        internal double? End;

        internal object Page()
        {
            if (End.HasValue) return new { id, who, start, working, end = End.Value };
            return new { id, who, start, working };
        }
    }

    // The UI thread owns the selection. There are no background scans or callbacks.
    internal sealed class AgentWatch : IDisposable
    {
        internal static readonly Source[] Sources = { Source.Codex, Source.Claude, Source.Ant, Source.Dsh };
        private readonly Dictionary<Source, HookInput> inputs = new Dictionary<Source, HookInput>();
        private readonly JavaScriptSerializer json = new JavaScriptSerializer();
        private readonly Func<Source, bool, HookInput> open;
        private readonly IRequestMemory memory;
        private readonly HashSet<Source> remembered = new HashSet<Source>();

        internal AgentWatch(Func<Source, bool, HookInput> open, IRequestMemory memory = null)
        {
            this.open = open;
            this.memory = memory;
            if (memory == null) return;
            foreach (var source in Sources)
            {
                if (!memory.Contains(source)) continue;
                remembered.Add(source);
                var input = open(source, true);
                if (input != null) inputs.Add(source, input);
            }
        }

        internal bool Remembered(Source source) { return remembered.Contains(source); }
        internal bool AnyRemembered { get { return remembered.Count != 0; } }

        internal static string Title(Source source)
        {
            switch (source)
            {
                case Source.Codex: return "Codex";
                case Source.Claude: return "Claude Code";
                case Source.Ant: return "Antigravity";
                case Source.Dsh: return "DeepSeek Harness";
                default: throw new ArgumentOutOfRangeException("source");
            }
        }

        internal bool Empty { get { return inputs.Count == 0; } }
        internal bool Enabled(Source source) { return inputs.ContainsKey(source); }

        internal bool Start(Source source, Consent consent)
        {
            if (Enabled(source) || Remembered(source)) return false;
            HookInput input = open(source, consent != Consent.All);
            if (input == null) return false;
            if (consent == Consent.Remember)
            {
                if (memory == null || !memory.Change(source, true))
                {
                    input.Dispose();
                    return false;
                }
                remembered.Add(source);
            }
            inputs.Add(source, input);
            return true;
        }

        internal bool Stop(Source source)
        {
            HookInput input;
            if (inputs.TryGetValue(source, out input))
            {
                inputs.Remove(source);
                input.Dispose();
            }
            if (!Remembered(source)) return true;
            if (!memory.Change(source, false)) return false;
            remembered.Remove(source);
            return true;
        }

        internal bool StopAll()
        {
            bool success = true;
            foreach (var source in Sources)
                if (!Stop(source)) success = false;
            return success;
        }

        internal string PageState(double? time = null, Action<Source> revoked = null)
        {
            double now = time ?? DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() / 1000.0;
            var output = new List<AgentRun>();
            foreach (var pair in inputs)
            {
                pair.Value.Collect(output, now);
                if (pair.Value.Revoked && revoked != null) revoked(pair.Key);
            }
            return json.Serialize(output.ConvertAll(run => run.Page()));
        }

        public void Dispose()
        {
            foreach (var input in inputs.Values) input.Dispose();
            inputs.Clear();
        }
    }
}
