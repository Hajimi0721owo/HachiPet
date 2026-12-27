using System;
using System.IO;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Windows.Forms;

namespace HachiPet
{
    internal static class WaitMenu
    {
        internal static ToolStripMenuItem Create(AgentWatch watch, Action<Source?> changed, bool isolated)
        {
            var menu = new ToolStripMenuItem("陪我等 AI");
            var all = new ToolStripMenuItem("全部停止");
            Action refresh = delegate
            {
                foreach (var key in AgentWatch.Sources)
                {
                    var item = (ToolStripMenuItem)menu.DropDownItems[(int)key];
                    item.Checked = watch.Enabled(key);
                    string suffix = item.Checked ? " · 已记住，点此关闭并忘记" : " · 未启动，点此忘记";
                    item.Text = AgentWatch.Title(key) + (watch.Remembered(key) ? suffix : "");
                }
                all.Text = watch.AnyRemembered ? "全部停止并忘记" : "全部停止";
                all.Enabled = !watch.Empty || watch.AnyRemembered;
            };
            foreach (Source source in AgentWatch.Sources)
            {
                var row = new ToolStripMenuItem(AgentWatch.Title(source));
                row.Enabled = !isolated;
                row.ToolTipText = "再次点击停止接收并忘记授权";
                row.Click += delegate
                {
                    if (watch.Enabled(source) || watch.Remembered(source))
                    {
                        bool cleared = watch.Stop(source);
                        changed(source);
                        if (!cleared) WarnMemory();
                    }
                    else
                    {
                        Consent? consent = Confirm(source);
                        if (!consent.HasValue) return;
                        if (!watch.Start(source, consent.Value))
                        {
                            MessageBox.Show("无法开启接收或保存选择。请检查权限和其他桌宠实例。", "哈基米桌宠");
                            return;
                        }
                        changed(null);
                    }
                    refresh();
                };
                menu.DropDownItems.Add(row);
            }
            menu.DropDownItems.Add(new ToolStripSeparator());
            menu.DropDownItems.Add("复制接入指引", null, delegate { CopyInstructions(); });
            all.Click += delegate
            {
                bool cleared = watch.StopAll();
                changed(null);
                refresh();
                if (!cleared) WarnMemory();
            };
            menu.DropDownItems.Add(all);
            refresh();
            return menu;
        }

        private static void WarnMemory()
        {
            MessageBox.Show("接收已停止，但部分记忆未清除。请再次点击忘记，避免重启时再次等待。", "哈基米桌宠");
        }

        private static Consent? Confirm(Source source)
        {
            using (var dialog = new Form())
            {
                dialog.Text = "怎么陪你等 " + AgentWatch.Title(source) + "？";
                dialog.FormBorderStyle = FormBorderStyle.FixedDialog;
                dialog.StartPosition = FormStartPosition.CenterScreen;
                dialog.MaximizeBox = dialog.MinimizeBox = false;
                dialog.AutoSize = true;
                dialog.AutoSizeMode = AutoSizeMode.GrowAndShrink;
                var choices = new FlowLayoutPanel
                {
                    FlowDirection = FlowDirection.TopDown, WrapContents = false, AutoSize = true,
                    AutoSizeMode = AutoSizeMode.GrowAndShrink, Padding = new Padding(14)
                };
                choices.Controls.Add(new Label
                {
                    AutoSize = true, MaximumSize = new Size(360, 0), Margin = new Padding(3, 3, 3, 12),
                    Text = source == Source.Dsh
                        ? "DeepSeek Harness 目前只支持「仅本次全部会话」。\n\n"
                            + "DSH 的 host 插件只传匿名来源、开始时间与工作状态，不读聊天记录。"
                        : "选「记住」后，每次打开只等你说「哈基米，陪我干活」。不记上次会话，再点菜单可关闭并忘记。首次需按复制指引接入。\n\n"
                            + "钩子会在内存中处理可能含对话的输入，核对工具调用和回执，只传匿名状态与代号。"
                            + "桌宠会参考键鼠空闲及 agy 进程，不读聊天日志。"
                });
                string[] labels = source == Source.Dsh
                    ? new string[] { "仅本次全部会话", "取消" }
                    : new string[] { "记住，只等我叫她", "仅本次等我叫她", "仅本次全部会话", "取消" };
                DialogResult[] results = source == Source.Dsh
                    ? new DialogResult[] { DialogResult.Retry, DialogResult.Cancel }
                    : new DialogResult[] { DialogResult.Yes, DialogResult.OK, DialogResult.Retry, DialogResult.Cancel };
                for (int index = 0; index < labels.Length; index++)
                {
                    var button = new Button { Text = labels[index], AutoSize = true,
                        MinimumSize = new Size(360, 32), DialogResult = results[index] };
                    choices.Controls.Add(button);
                    if (button.DialogResult == DialogResult.Cancel)
                    {
                        dialog.CancelButton = button;
                        button.TabIndex = 0;
                    }
                    else button.TabIndex = index + 1;
                }
                dialog.Controls.Add(choices);
                dialog.AcceptButton = dialog.CancelButton;
                switch (dialog.ShowDialog())
                {
                    case DialogResult.Yes: return Consent.Remember;
                    case DialogResult.OK: return Consent.Once;
                    case DialogResult.Retry: return Consent.All;
                    default: return null;
                }
            }
        }

        private static void CopyInstructions()
        {
            try
            {
                string path = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "WAIT_AI.txt");
                string text = File.ReadAllText(path);
                if (!String.IsNullOrWhiteSpace(text))
                {
                    Clipboard.SetText(text);
                    return;
                }
            }
            catch (IOException) { CopyFailed(); return; }
            catch (UnauthorizedAccessException) { CopyFailed(); return; }
            catch (ExternalException) { CopyFailed(); return; }
            CopyFailed();
        }

        private static void CopyFailed()
        {
            MessageBox.Show("复制失败。请打开本版 GUIDE.md，手动复制接入指引。", "哈基米桌宠");
        }
    }
}
