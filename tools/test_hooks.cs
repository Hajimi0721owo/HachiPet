// Only private fixture maps. Do not connect the actual app's channels.
using System;
using System.Globalization;
using System.Collections.Generic;
using System.IO;
using System.IO.MemoryMappedFiles;
using System.Threading;

namespace HachiPet
{
    static class TestHooks
    {
        static int Main(string[] args)
        {
            if (args.Length != 2) return 2;
            try { return Run(args); }
            catch (Exception error)
            {
                Console.Error.WriteLine("FAIL hooks 0x" + error.HResult.ToString("X8", CultureInfo.InvariantCulture));
                return 3;
            }
        }

        private sealed class Memory : IRequestMemory
        {
            private readonly HashSet<Source> saved = new HashSet<Source>();
            public bool Contains(Source source) { return saved.Contains(source); }
            public bool Change(Source source, bool remember)
            {
                if (remember) saved.Add(source);
                else saved.Remove(source);
                return true;
            }
        }

        private static int Run(string[] args)
        {
            bool windows = Environment.OSVersion.Platform == PlatformID.Win32NT;
            const int size = 20 + 256 * 145;
            var memory = new Memory();
            Func<AgentWatch> create = () => new AgentWatch((source, requestOnly) =>
            {
                string key = source.ToString().ToLowerInvariant();
                string name = args[1] + key;
                var map = windows ? MemoryMappedFile.CreateNew(name, size)
                    : MemoryMappedFile.CreateFromFile(Path.Combine(args[0], key), FileMode.OpenOrCreate, null, size);
                var gate = windows ? new Mutex(false, name + ".gate") : new Mutex();
                return new HookInput(source, map, gate, requestOnly, (reply, value) =>
                {
                    if (windows) SessionScope.Answer(name + ".answer." + reply, value);
                    else Console.WriteLine("answer " + key + " " + reply + " " + value);
                });
            }, memory);
            var watch = create();
            try
            {
                string command;
                while ((command = Console.ReadLine()) != null)
                {
                    var values = command.Split(' ');
                    if (values[0] == "page")
                        Console.WriteLine(watch.PageState(double.Parse(values[1], CultureInfo.InvariantCulture)));
                    else if (values[0] == "frame")
                    {
                        var revoked = new List<string>();
                        string rows = watch.PageState(double.Parse(values[1], CultureInfo.InvariantCulture),
                            item => revoked.Add(item.ToString().ToLowerInvariant()));
                        revoked.Sort();
                        Console.WriteLine(string.Join(",", revoked) + "|" + rows);
                    }
                    else if (values[0] == "restart")
                    {
                        watch.Dispose();
                        watch = create();
                        var keys = new List<string>();
                        foreach (var item in AgentWatch.Sources)
                            if (watch.Enabled(item)) keys.Add(item.ToString().ToLowerInvariant());
                        keys.Sort();
                        Console.WriteLine(keys.Count == 0 ? "empty" : string.Join(",", keys));
                    }
                    else if (values[0] == "open" || values[0] == "once" || values[0] == "remember")
                    {
                        var source = (Source)Enum.Parse(typeof(Source), values[1], true);
                        Consent consent = values[0] == "open" ? Consent.All :
                            values[0] == "once" ? Consent.Once : Consent.Remember;
                        Console.WriteLine(watch.Start(source, consent) ? "ready" : "unavailable");
                    }
                    else if (values[0] == "stop")
                    {
                        if (values.Length == 1) watch.StopAll();
                        else watch.Stop((Source)Enum.Parse(typeof(Source), values[1], true));
                        Console.WriteLine("stopped");
                    }
                    else return 1;
                }
            }
            finally { watch.Dispose(); }
            return 0;
        }
    }
}
