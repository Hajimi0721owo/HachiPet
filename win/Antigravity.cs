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
    // Layout shared with tools/antigravity.py: 16-byte salt, uint32 count, 256 x 80-byte frames.
    internal sealed class AntigravityInput : IDisposable
    {
        private const string Name = @"Local\HachiPet.Ant.v3";
        private const int Header = 20, Frame = 80, Limit = 256;
        private readonly Mutex gate;
        private readonly MemoryMappedFile map;
        private readonly MemoryMappedViewAccessor view;
        private readonly Dictionary<string, Turn> turns = new Dictionary<string, Turn>();
        private bool closed;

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
                run.Uncertain = Pid == 0 && (now - Seen >= 12 || crossedWhileSilent);
                return run;
            }

            // PageState rewrites ids in place. Always give it a snapshot.
            internal AgentRun Snapshot(bool working)
            {
                return new AgentRun { id = Id, who = "Antigravity", start = Start, working = working };
            }
        }

        public static AntigravityInput Open()
        {
            try
            {
                var mutex = new Mutex(false, Name + ".gate");
                try
                {
                    var memory = MemoryMappedFile.CreateOrOpen(Name, Header + Limit * Frame);
                    return new AntigravityInput(memory, mutex);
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

        internal AntigravityInput(MemoryMappedFile map, Mutex mutex)
        {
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
            }
        }

        public void Collect(List<AgentRun> output, double now)
        {
            lock (turns)
            {
                if (closed) return;
                foreach (string key in new List<string>(turns.Keys))
                {
                    double age = now - turns[key].Seen;
                    if (age >= 660 || age < -2) turns.Remove(key);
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
                    if (drained && turn.HasExited()) turns.Remove(key);
                    else output.Add(turn.Activity(now));
                }
            }
        }

        private void Accept(byte[] frame, List<AgentRun> output, double now)
        {
            if (frame[79] != '\n') return;
            for (int i = 1; i <= 32; i++)
            {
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
            Turn turn;
            if (frame[0] == 'R' && turns.TryGetValue(key, out turn))
            {
                if (time <= turn.Seen) return;
                turns.Remove(key);
            }
            if (turns.TryGetValue(key, out turn))
            {
                if (time < turn.Seen) return;
                if (frame[0] == 'B' || frame[0] == 'H')
                {
                    if (frame[0] == 'B' && pid > 1)
                    {
                        turn.Pid = pid;
                        turn.Birth = birth;
                    }
                    turn.Seen = time;
                }
                else if (frame[0] == 'S' || frame[0] == 'X')
                {
                    // Preserve this edge even if the next turn starts before the next poll.
                    turns.Remove(key);
                    if (frame[0] == 'S' && time - turn.Start >= 45)
                        output.Add(turn.Snapshot(false));
                }
            }
            else if ((frame[0] == 'B' || frame[0] == 'R') && turns.Count < Limit)
            {
                turns[key] = new Turn { Start = time, Seen = time, Pid = pid, Birth = birth };
            }
        }
    }
}
