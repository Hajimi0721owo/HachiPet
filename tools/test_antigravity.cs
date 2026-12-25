// Headless driver. Windows uses an isolated named map, Mono uses a fixture file.
using System;
using System.IO;
using System.IO.MemoryMappedFiles;
using System.Threading;

namespace HachiPet
{
    static class AntTest
    {
        static int Main(string[] args)
        {
            AgentWatch watch = null;
            AntigravityInput input = null;
            const int size = 20 + 256 * 80;
            string command;
            while ((command = Console.ReadLine()) != null)
            {
                if (command == "open")
                {
                    bool windows = Environment.OSVersion.Platform == PlatformID.Win32NT;
                    var map = windows ? MemoryMappedFile.CreateNew(args[1], size)
                        : MemoryMappedFile.CreateFromFile(Path.Combine(args[0], "buffer"), FileMode.OpenOrCreate, null, size);
                    var gate = windows ? new Mutex(false, args[1] + ".gate") : new Mutex();
                    input = new AntigravityInput(map, gate);
                    watch = new AgentWatch(args[0], input);
                    Console.WriteLine("ready");
                }
                else if (command == "page") Console.WriteLine(watch == null ? "[]" : watch.PageState());
                else if (command == "expire")
                {
                    var runs = new System.Collections.Generic.List<AgentRun>();
                    input.Collect(runs, DateTimeOffset.UtcNow.ToUnixTimeSeconds() + 700);
                    Console.WriteLine(runs.Count);
                }
                else if (command == "stop")
                {
                    watch.Dispose();
                    watch = null;
                    Console.WriteLine("stopped");
                }
                else return 1;
            }
            if (watch != null) watch.Dispose();
            return 0;
        }
    }
}
