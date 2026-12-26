using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.IO.MemoryMappedFiles;
using System.Text;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;
using System.Threading;

namespace HachiPet
{
    // Local to this Windows logon session. No file, network listener or background thread.
    // Layout shared with tools/hachipet_hook.py: 16-byte salt, uint32 count, 256 x 145-byte frames.
    internal sealed class HookInput : IDisposable
    {
        private readonly Source source;
        private readonly Dictionary<string, double> finished = new Dictionary<string, double>();
        private const int Header = 20, Frame = 145, Limit = 256;
        private readonly Mutex gate;
        private readonly MemoryMappedFile map;
        private readonly MemoryMappedViewAccessor view;
        private readonly Dictionary<string, Turn> turns = new Dictionary<string, Turn>();
        private bool closed;
        private readonly SessionScope selection;
        internal bool Revoked { get; private set; }

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern SafeProcessHandle OpenProcess(uint access, bool inherit, uint processId);

        [DllImport("kernel32.dll")]
        private static extern bool GetProcessTimes(SafeProcessHandle handle, out long creation,
            out long exit, out long kernel, out long user);

        [DllImport("kernel32.dll")]
        private static extern uint WaitForSingleObject(SafeProcessHandle handle, uint timeout);

        private sealed class Turn
        {
            internal readonly string Id = Guid.NewGuid().ToString("N");
            internal Source Source;
            internal double Start, Seen;
            internal uint Pid;
            internal long Birth;

            internal bool HasExited()
            {
                if (Pid == 0) return false;
                // Query this launcher only. No access is inconclusive; invalid PID
                // or a different creation time means this particular CLI exited.
                using (var handle = OpenProcess(0x101000, false, Pid))
                {
                    if (handle.IsInvalid) return Marshal.GetLastWin32Error() == 87;
                    long created, exited, kernel, user;
                    return WaitForSingleObject(handle, 0) == 0 ||
                        (GetProcessTimes(handle, out created, out exited, out kernel, out user) && created != Birth);
                }
            }

            // Hide stale activity without deleting the turn. Only fresh evidence
            // at or beyond 45 seconds may start a previously unverified animation.
            internal AgentRun Activity(double now)
            {
                var run = Snapshot(true);
                bool crossedWhileSilent = now - Start >= 45 && Seen - Start < 45;
                if (Pid == 0 && (now - Seen >= 12 || crossedWhileSilent)) run.working = null;
                return run;
            }

            internal AgentRun Snapshot(bool working)
            {
                return new AgentRun { id = Id, who = AgentWatch.Title(Source), start = Start, working = working };
            }
        }

        public static HookInput Open(Source source, bool requestOnly)
        {
            string name = @"Local\HachiPet.Hooks3." + source.ToString().ToLowerInvariant();
            try
            {
                var mutex = new Mutex(false, name + ".gate");
                try
                {
                    var memory = MemoryMappedFile.CreateNew(name, Header + Limit * Frame);
                    return new HookInput(source, memory, mutex, requestOnly);
                }
                catch
                {
                    mutex.Dispose();
                    throw;
                }
            }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
            catch (WaitHandleCannotBeOpenedException) { }
            catch (ArgumentException) { }
            catch (System.Security.SecurityException) { }
            return null;
        }

        internal HookInput(Source source, MemoryMappedFile map, Mutex mutex, bool requestOnly, Action<string, string> answer = null)
        {
            this.source = source;
            selection = new SessionScope(source, answer, requestOnly);
            this.map = map;
            gate = mutex;
            try
            {
                if (!Enter(100)) throw new IOException();
                try
                {
                    view = map.CreateViewAccessor(0, Header + Limit * Frame);
                    view.Write(16, 0);
                    view.WriteArray(0, Guid.NewGuid().ToByteArray(), 0, 16);
                }
                finally { gate.ReleaseMutex(); }
            }
            catch
            {
                if (view != null) view.Dispose();
                map.Dispose();
                throw;
            }
        }

        private bool Enter(int timeout)
        {
            try { return gate.WaitOne(timeout); }
            catch (AbandonedMutexException) { return true; }
        }

        public void Dispose()
        {
            lock (turns)
            {
                if (closed) return;
                closed = true;
                view.WriteArray(0, new byte[Header], 0, Header);
                view.Dispose();
                map.Dispose();
                gate.Dispose();
                turns.Clear();
                finished.Clear();
            }
        }

        public void Collect(List<AgentRun> output, double now)
        {
            lock (turns)
            {
                if (closed) return;
                Revoked = false;
                selection.Expire(now);
                foreach (string key in new List<string>(finished.Keys))
                    if (now - finished[key] >= 660) finished.Remove(key);
                foreach (string key in new List<string>(turns.Keys))
                {
                    double age = now - turns[key].Seen;
                    if (age >= 660 || age < -2) Retire(key, now);
                }
                bool drained = Enter(0);
                if (drained)
                {
                    try
                    {
                        int count = view.ReadInt32(16);
                        view.Write(16, 0);
                        byte[] frame = new byte[Frame];
                        for (int i = 0; i < count && i < Limit; i++)
                        {
                            view.ReadArray(Header + i * Frame, frame, 0, Frame);
                            Accept(frame, output, now);
                        }
                    }
                    finally { gate.ReleaseMutex(); }
                }
                // Process queued Stop frames before retiring an exited CLI.
                foreach (var key in new List<string>(turns.Keys))
                {
                    Turn turn = turns[key];
                    if (drained && turn.HasExited()) Retire(key, now);
                    else output.Add(turn.Activity(now));
                }
            }
        }

        private void Retire(string key, double time)
        {
            turns.Remove(key);
            if (finished.Count >= 512)
            {
                string oldest = null;
                foreach (var pair in finished)
                    if (oldest == null || pair.Value < finished[oldest]) oldest = pair.Key;
                finished.Remove(oldest);
            }
            finished[key] = time;
        }

        private void Accept(byte[] frame, List<AgentRun> output, double now)
        {
            if (frame[144] != '\n') return;
            for (int i = 1; i <= 142; i++)
            {
                if (i >= 33 && i < 79) continue;
                byte digit = frame[i];
                if (!(digit >= '0' && digit <= '9') && !(digit >= 'a' && digit <= 'f')) return;
            }
            for (int i = 33; i < 79; i++)
                if (frame[i] < '0' || frame[i] > '9') return;
            long micros, birth;
            uint pid;
            var culture = CultureInfo.InvariantCulture;
            if (!long.TryParse(Encoding.ASCII.GetString(frame, 33, 16), NumberStyles.None, culture, out micros) ||
                !uint.TryParse(Encoding.ASCII.GetString(frame, 49, 10), NumberStyles.None, culture, out pid) ||
                !long.TryParse(Encoding.ASCII.GetString(frame, 59, 20), NumberStyles.None, culture, out birth) ||
                (pid == 0) != (birth == 0) || pid == 1) return;
            double time = micros / 1000000.0;
            if (time > now + 2 || now - time >= 660) return;
            string key = Encoding.ASCII.GetString(frame, 1, 32);
            string scope = Encoding.ASCII.GetString(frame, 79, 32);
            char action = (char)frame[0], verb = (char)frame[143];
            if (action == 'P' || action == 'I' || action == 'C' || action == '?')
            {
                if (pid != 0) return;
                string extra = Encoding.ASCII.GetString(frame, 111, 32);
                if (selection.Control(action, key, scope, extra, verb, time, now))
                {
                    Revoked = true;
                    turns.Clear();
                    output.RemoveAll(row => row.who == AgentWatch.Title(source));
                }
                return;
            }
            if (action == 'S' || action == 'X') selection.Ended(key);
            if (verb != '-' || !selection.Allows(scope, time)) return;
            Turn turn;
            if (source != Source.Ant && pid != 0) return;
            if (frame[0] == 'R' && source == Source.Ant)
            {
                if (turns.TryGetValue(key, out turn) && (time <= turn.Seen || time - turn.Start < 1)) return;
                double ended;
                if (finished.TryGetValue(key, out ended) && time <= ended) return;
                finished.Remove(key);
                turns.Remove(key);
            }
            else if (frame[0] == 'B' && source != Source.Ant)
            {
                if (turns.ContainsKey(key) || finished.ContainsKey(key)) return;
            }
            else if (turns.TryGetValue(key, out turn))
            {
                if (time < turn.Seen) return;
                if (frame[0] == 'H') turn.Seen = time;
                else if (frame[0] == 'S' || frame[0] == 'X')
                {
                    Retire(key, time);
                    if (frame[0] == 'S' && time - turn.Start >= 45 && now - time <= 120)
                    {
                        var completed = turn.Snapshot(false);
                        completed.End = time;
                        output.Add(completed);
                    }
                }
                return;
            }
            else
            {
                if (frame[0] == 'S' || frame[0] == 'X') Retire(key, time);
                return;
            }
            if (turns.Count < Limit)
                turns[key] = new Turn { Source = source, Start = time, Seen = time, Pid = pid, Birth = birth };
        }
    }
}
