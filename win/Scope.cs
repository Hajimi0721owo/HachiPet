using System;
using System.Collections.Generic;
using System.IO;
using System.IO.MemoryMappedFiles;
using System.Text;

namespace HachiPet
{
    // Same state transitions as mac/scope.swift. Records contain only local tags.
    internal sealed class SessionScope
    {
        private const string Zero = "00000000000000000000000000000000";
        private string selected; // null = authorized all, zero = waiting
        private readonly bool requestOnly;
        private readonly double callWindow;
        private readonly bool allowDelayedP;
        private double since;
        private readonly Action<string, string> answer;

        private sealed class Record
        {
            internal char Verb;
            internal string Scope, Extra;
            internal double Time;
        }

        private readonly Dictionary<string, Record> calls = new Dictionary<string, Record>();
        private readonly Dictionary<string, Record> intents = new Dictionary<string, Record>();
        private readonly Dictionary<string, Record> replies = new Dictionary<string, Record>();
        private readonly Dictionary<string, Record> consumed = new Dictionary<string, Record>();

        internal SessionScope(Source source, Action<string, string> reply, bool requestOnly)
        {
            this.requestOnly = requestOnly;
            // DSH emits tool/call before its approval prompt; the actual
            // pairing command, and therefore its I frame, can arrive much later.
            callWindow = source == Source.Dsh ? 900 : 90;
            // DSH's I frame may arrive before a queued P child even though the
            // event timestamp puts P first. Keep that P eligible while pending.
            allowDelayedP = source == Source.Dsh;
            selected = requestOnly ? Zero : null;
            string prefix = @"Local\HachiPet.Hooks3." + source.ToString().ToLowerInvariant() + ".answer.";
            answer = reply ?? ((name, state) => Answer(prefix + name, state));
        }

        internal static void Answer(string name, string state)
        {
            try
            {
                using (var map = MemoryMappedFile.OpenExisting(name, MemoryMappedFileRights.Write))
                using (var view = map.CreateViewAccessor(0, 16, MemoryMappedFileAccess.Write))
                {
                    var bytes = Encoding.ASCII.GetBytes(state);
                    view.WriteArray(0, bytes, 0, bytes.Length);
                    view.Write(15, (byte)1);
                }
            }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
            catch (ArgumentException) { }
            catch (System.Security.SecurityException) { }
        }

        private static void Prune(Dictionary<string, Record> items, double cutoff)
        {
            foreach (var key in new List<string>(items.Keys))
                if (items[key].Time <= cutoff) items.Remove(key);
        }

        internal void Expire(double now)
        {
            Prune(calls, now - callWindow);
            Prune(intents, now - 15);
            Prune(replies, now - 60);
            Prune(consumed, now - 90);
        }

        internal bool Allows(string scope, double time)
        {
            return scope != Zero && time >= since && (selected == null || selected == scope);
        }

        internal void Ended(string turn)
        {
            foreach (var key in new List<string>(calls.Keys))
                if (calls[key].Extra == turn) calls.Remove(key);
        }

        private string Status(string scope)
        {
            if (selected == null) return "all";
            if (selected == Zero) return "paused";
            return selected == scope ? "here" : "elsewhere";
        }

        internal bool Control(char action, string key, string scope, string extra,
                              char verb, double time, double now)
        {
            if (now - time >= 15) return false;
            if (action == '?')
            {
                Record result;
                answer(extra, replies.TryGetValue(key, out result) ? result.Extra : "unconfirmed");
                return false;
            }
            if (time < since && !(allowDelayedP && action == 'P' && selected == Zero
                                  && intents.Count > 0 && (verb == 'b' || verb == '!'))) return false;
            var record = new Record { Verb = verb, Scope = scope, Extra = extra, Time = time };
            if (action == 'P')
            {
                if (scope != Zero && calls.Count < 64 && !calls.ContainsKey(key)) calls[key] = record;
                return false;
            }
            if (action == 'I')
            {
                if (consumed.ContainsKey(key) || intents.ContainsKey(key) || intents.Count >= 32) return false;
                intents[key] = record;
                if (selected == null && (verb == 'b' || verb == '!'))
                {
                    selected = Zero;
                    since = time;
                    replies.Clear();
                    intents.Clear();
                    intents[key] = record;
                    foreach (string id in new List<string>(calls.Keys))
                        if (calls[id].Verb != 'b') calls.Remove(id);
                    return true;
                }
                return false;
            }
            Record start, request;
            if (action != 'C' || !calls.TryGetValue(key, out start) || !intents.TryGetValue(extra, out request)
                || start.Scope != scope || start.Verb != verb || request.Verb != verb
                || start.Time > request.Time || request.Time > time
                || (request.Scope != Zero && request.Scope != scope)
                || consumed.ContainsKey(extra) || consumed.Count >= 256) return false;
            calls.Remove(key);
            intents.Remove(extra);
            consumed[extra] = new Record { Time = now };

            string previous = selected;
            if (Status(scope) != "elsewhere")
            {
                switch (verb)
                {
                    case 'b': selected = scope; break;
                    case 'u': selected = Zero; break;
                    case 'a':
                        if (requestOnly)
                        {
                            replies[extra] = new Record { Time = now, Extra = "restricted" };
                            return false;
                        }
                        selected = null;
                        break;
                    case 'q': break;
                    default: return false;
                }
            }
            bool changed = previous != selected;
            if (changed)
            {
                since = time;
                calls.Clear();
                intents.Clear();
                replies.Clear();
            }
            replies[extra] = new Record { Time = now, Extra = Status(scope) };
            return changed;
        }
    }
}
