/**
 * dsh-memory-confluence — 记忆汇流（client 半边）
 *
 * 免构建浏览器 bundle。右侧栏标签页 + 设置页入口：
 * 只读扫描报告、定时开关、记忆包导入。
 *
 * @module dsh-memory-confluence/client
 */
window.__ModuleLoader__.load({
  id: 'dsh-memory-confluence',
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });

    var react = require('react');
    var h = react.createElement;
    var useState = react.useState;
    var useEffect = react.useEffect;
    var useCallback = react.useCallback;

    var TAB_ID = 'memory-confluence';
    var TAB_KIND = 'memory-confluence';
    var API = '/dsh-memory-confluence';
    var KIND_LABELS = {
      'generic': '通用 Markdown 记忆目录',
      'dsbot-team': 'DS Bot 团队记忆',
      'workbuddy': 'WorkBuddy 桌面记忆',
      'workbuddy-code': 'WorkBuddy Code 记忆',
      'claude-auto': 'Claude Code 自动记忆',
      'codex-memory': 'Codex 记忆',
      'pi-memory': 'Pi 记忆',
      'zcode-memory': 'ZCode 记忆',
      'qoder-memory': 'Qoder 记忆',
    };
    var KIND_OPTIONS = [
      'generic', 'claude-auto', 'codex-memory', 'pi-memory', 'zcode-memory',
      'qoder-memory', 'workbuddy-code', 'workbuddy', 'dsbot-team',
    ];

    var CSS = [
      '.mc-root{display:flex;flex-direction:column;height:100%;min-height:0;overflow:hidden;font-size:13px;',
      'color:var(--dsw-alias-label-primary,inherit);background:var(--dsw-alias-bg-base,transparent)}',
      '.mc-scroll{overflow-y:auto;padding:12px 14px 24px;display:flex;flex-direction:column;gap:14px;min-height:0}',
      '.mc-h1{margin:0;font-size:16px;font-weight:600}',
      '.mc-sub{margin:2px 0 0;font-size:12px;opacity:.65;line-height:1.5}',
      '.mc-card{border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.28));border-radius:10px;overflow:hidden}',
      '.mc-row{display:flex;align-items:flex-start;gap:10px;padding:11px 12px;border-top:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.18))}',
      '.mc-row:first-child{border-top:none}',
      '.mc-grow{flex:1;min-width:0}',
      '.mc-title{font-weight:600;font-size:13px;line-height:1.4}',
      '.mc-desc{margin-top:2px;font-size:12px;opacity:.65;line-height:1.5;word-break:break-word}',
      '.mc-meta{font-size:12px;opacity:.6;margin-top:3px;line-height:1.5}',
      '.mc-sw{flex:0 0 auto;width:40px;height:22px;border-radius:11px;border:none;cursor:pointer;padding:0;position:relative;',
      'background:var(--dsw-alias-border-l2,rgba(128,128,128,.4));transition:background .15s}',
      '.mc-sw[data-on="1"]{background:#2f8f5b}',
      '.mc-sw:disabled{opacity:.5;cursor:progress}',
      '.mc-knob{position:absolute;top:2px;left:2px;width:18px;height:18px;border-radius:50%;background:#fff;transition:left .15s}',
      '.mc-sw[data-on="1"] .mc-knob{left:20px}',
      '.mc-btn{border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.3));background:none;color:inherit;',
      'font-size:12px;border-radius:7px;padding:4px 10px;cursor:pointer}',
      '.mc-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16))}',
      '.mc-btn:disabled{opacity:.45;cursor:progress}',
      '.mc-btnprimary{border-color:var(--dsw-alias-accent,rgba(80,140,255,.6));font-weight:600}',
      '.mc-input{width:100%;box-sizing:border-box;font:inherit;font-size:12px;padding:8px 10px;border-radius:7px;',
      'border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.32));',
      'background:var(--dsw-alias-bg-base,transparent);color:var(--dsw-alias-label-primary,inherit)}',
      '.mc-input:focus{outline:2px solid var(--dsw-alias-focus-ring,rgba(80,140,255,.55));outline-offset:1px}',
      '.mc-select{font:inherit;font-size:12px;padding:7px 8px;border-radius:7px;max-width:100%;',
      'border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.32));',
      'background:var(--dsw-alias-bg-base,transparent);color:var(--dsw-alias-label-primary,inherit)}',
      '.mc-actions{display:flex;gap:6px;align-items:center;flex-wrap:wrap}',
      '.mc-btn-sm{padding:2px 7px;font-size:11px}',
      '.mc-warn{padding:9px 12px;border-radius:8px;font-size:12px;line-height:1.6;',
      'background:rgba(210,140,40,.12);border:1px solid rgba(210,140,40,.34)}',
      '.mc-note{padding:7px 10px;border-radius:7px;font-size:12px;line-height:1.5;',
      'background:rgba(70,150,90,.14);border:1px solid rgba(70,150,90,.34)}',
      '.mc-err{padding:10px 14px;font-size:12px;color:#d9534f;line-height:1.6}',
      '.mc-badge{font-size:11px;opacity:.6;margin-left:auto;white-space:nowrap}',
      '.mc-pill{display:inline-block;font-size:11px;border-radius:999px;padding:1px 7px;margin-right:5px;',
      'border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.3))}',
      '.mc-pill-new{color:#2f8f5b;border-color:rgba(47,143,91,.5)}',
      '.mc-pill-conflict{color:#c47a1a;border-color:rgba(196,122,26,.55)}',
      '.mc-pill-duplicate{opacity:.6}',
      '.mc-sec{margin:0;font-size:11px;letter-spacing:.06em;opacity:.55}',
      '.mc-sechead{display:flex;align-items:center;gap:8px;margin:0 0 8px}',
      '.mc-sechead > .mc-sec{flex:1;min-width:0}',
      '.mc-empty{padding:14px 12px;font-size:12px;opacity:.55;line-height:1.6}',
      '.mc-modal-back{position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:20px}',
      '.mc-modal{width:min(560px,100%);max-height:min(620px,90vh);display:flex;flex-direction:column;border-radius:12px;',
      'background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-primary,#222);',
      'border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.35));box-shadow:0 18px 50px rgba(0,0,0,.35)}',
      '.mc-modal-head{display:flex;align-items:center;gap:8px;padding:12px 14px;border-bottom:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2))}',
      '.mc-modal-head .mc-title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.mc-dirs{overflow:auto;padding:8px;display:flex;flex-direction:column;gap:2px;min-height:180px}',
      '.mc-dir{display:flex;align-items:center;gap:8px;width:100%;text-align:left;border:none;background:none;color:inherit;',
      'padding:7px 9px;border-radius:7px;cursor:pointer;font-size:12px}',
      '.mc-dir:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16))}',
    ].join('');

    function ensureStyle() {
      var id = 'dsh-memory-confluence-style';
      if (typeof document === 'undefined') return function () {};
      var old = document.getElementById(id);
      if (old !== null) old.remove();
      var style = document.createElement('style');
      style.id = id;
      style.textContent = CSS;
      document.head.appendChild(style);
      return function () { try { style.remove(); } catch (_) { /* 已移除 */ } };
    }

    function Toggle(props) {
      return h('button', {
        className: 'mc-sw',
        type: 'button',
        'data-on': props.on ? '1' : '0',
        disabled: props.disabled === true,
        title: props.title || '',
        'aria-label': props.title || '开关',
        onClick: props.onClick,
      }, h('span', { className: 'mc-knob' }));
    }

    function fmtTime(value) {
      if (typeof value !== 'string' || value === '') return '—';
      var d = new Date(value);
      if (isNaN(d.getTime())) return value;
      return d.toLocaleString();
    }

    function statusLabel(status) {
      if (status === 'new') return '新';
      if (status === 'duplicate') return '重复';
      if (status === 'conflict') return '冲突';
      return status || '';
    }

    function statusClass(status) {
      if (status === 'new') return 'mc-pill mc-pill-new';
      if (status === 'conflict') return 'mc-pill mc-pill-conflict';
      return 'mc-pill mc-pill-duplicate';
    }

    function ConfluencePanel() {
      var snapState = useState(null);
      var snap = snapState[0];
      var setSnap = snapState[1];
      var busyState = useState('');
      var busy = busyState[0];
      var setBusy = busyState[1];
      var errState = useState('');
      var error = errState[0];
      var setError = errState[1];
      var noteState = useState('');
      var notice = noteState[0];
      var setNotice = noteState[1];
      var packState = useState('');
      var packPath = packState[0];
      var setPackPath = packState[1];
      var intervalState = useState('7');
      var interval = intervalState[0];
      var setIntervalDays = intervalState[1];
      var candidatesState = useState([]);
      var candidates = candidatesState[0];
      var setCandidates = candidatesState[1];
      var discoveringState = useState(false);
      var discovering = discoveringState[0];
      var setDiscovering = discoveringState[1];
      var manualPathState = useState('');
      var manualPath = manualPathState[0];
      var setManualPath = manualPathState[1];
      var manualKindState = useState('generic');
      var manualKind = manualKindState[0];
      var setManualKind = manualKindState[1];
      var manualLabelState = useState('');
      var manualLabel = manualLabelState[0];
      var setManualLabel = manualLabelState[1];
      var browseOpenState = useState(false);
      var browseOpen = browseOpenState[0];
      var setBrowseOpen = browseOpenState[1];
      var browseDataState = useState(null);
      var browseData = browseDataState[0];
      var setBrowseData = browseDataState[1];
      var browseErrorState = useState('');
      var browseError = browseErrorState[0];
      var setBrowseError = browseErrorState[1];
      var browseBusyState = useState(false);
      var browseBusy = browseBusyState[0];
      var setBrowseBusy = browseBusyState[1];

      var load = useCallback(function () {
        return fetch(API + '/snapshot').then(function (r) {
          if (!r.ok) throw new Error('读取失败（' + r.status + '）');
          return r.json();
        }).then(function (data) {
          setSnap(data);
          setIntervalDays(String(data.settings.intervalDays));
          setError('');
        }).catch(function (e) {
          setError(String(e && e.message ? e.message : e));
        });
      }, []);

      var discover = useCallback(function () {
        setDiscovering(true);
        return fetch(API + '/discover').then(function (r) {
          if (!r.ok) throw new Error('探测失败（' + r.status + '）');
          return r.json();
        }).then(function (data) {
          setCandidates(Array.isArray(data.candidates) ? data.candidates : []);
        }).catch(function (e) {
          setError(String(e && e.message ? e.message : e));
        }).finally(function () { setDiscovering(false); });
      }, []);

      useEffect(function () { void load(); void discover(); }, [load, discover]);

      function putSettings(patch) {
        setBusy('settings');
        setNotice('');
        return fetch(API + '/settings', {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(patch),
        }).then(function (r) {
          return r.json().then(function (data) {
            if (!r.ok) throw new Error(data && data.message ? data.message : '保存失败');
            return data;
          });
        }).then(function (data) {
          setSnap(function (old) {
            if (old === null) return old;
            return Object.assign({}, old, { settings: data.settings, nextScanAt: data.nextScanAt });
          });
          setError('');
        }).catch(function (e) {
          setError(String(e && e.message ? e.message : e));
        }).finally(function () { setBusy(''); });
      }

      function scanNow() {
        setBusy('scan');
        setNotice('');
        fetch(API + '/scan', { method: 'POST' }).then(function (r) {
          return r.json().then(function (data) {
            if (!r.ok) throw new Error(data && data.message ? data.message : '扫描失败');
            return data;
          });
        }).then(function (data) {
          setSnap(function (old) {
            if (old === null) return old;
            return Object.assign({}, old, { report: data.report, settings: data.settings, nextScanAt: data.nextScanAt });
          });
          setNotice('扫描完成：' + data.report.totals.entries + ' 条，冲突 ' + data.report.totals.conflicts + '。');
          setError('');
        }).catch(function (e) {
          setError(String(e && e.message ? e.message : e));
        }).finally(function () { setBusy(''); });
      }

      function importNow() {
        if (packPath.trim() === '') {
          setError('请先填写记忆包文件夹或 zip 的路径。');
          return;
        }
        setBusy('import');
        setNotice('');
        fetch(API + '/import', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ path: packPath.trim() }),
        }).then(function (r) {
          return r.json().then(function (data) {
            if (!r.ok) throw new Error(data && data.message ? data.message : '导入失败');
            return data;
          });
        }).then(function (data) {
          setNotice('导入完成：新写入 ' + data.imported.length + ' 条，重复 ' + data.duplicates.length + '，冲突 ' + data.conflicts.length + '。');
          setError('');
        }).catch(function (e) {
          setError(String(e && e.message ? e.message : e));
        }).finally(function () { setBusy(''); });
      }

      function addSource(source) {
        if (snap === null) return;
        var pathKey = String(source.path || '').replace(/\\/g, '/').toLowerCase();
        var exists = snap.settings.sources.some(function (s) {
          return String(s.path || '').replace(/\\/g, '/').toLowerCase() === pathKey;
        });
        if (exists) {
          setNotice('这个目录已经在扫描源里了。');
          return;
        }
        setNotice('');
        var next = snap.settings.sources.concat([Object.assign({ enabled: true }, source)]);
        void putSettings({ sources: next }).then(function (data) {
          if (data) setNotice('已添加：' + (source.label || KIND_LABELS[source.kind] || source.kind) + '。');
        });
      }

      function removeSource(id) {
        if (snap === null) return;
        void putSettings({ sources: snap.settings.sources.filter(function (s) { return s.id !== id; }) });
      }

      function addManual() {
        var p = manualPath.trim();
        if (p === '') {
          setError('请先选择或填写文件夹路径。');
          return;
        }
        addSource({
          kind: manualKind,
          path: p,
          label: manualLabel.trim(),
          enabled: true,
        });
        setManualPath('');
        setManualLabel('');
      }

      function browseTo(target) {
        setBrowseBusy(true);
        setBrowseError('');
        var suffix = target && String(target).trim() !== '' ? '?path=' + encodeURIComponent(String(target).trim()) : '';
        fetch(API + '/browse' + suffix).then(function (r) {
          return r.json().then(function (data) {
            if (!r.ok) throw new Error(data && data.message ? data.message : '打不开这个文件夹');
            return data;
          });
        }).then(function (data) {
          setBrowseData(data);
        }).catch(function (e) {
          setBrowseError(String(e && e.message ? e.message : e));
        }).finally(function () { setBrowseBusy(false); });
      }

      function openBrowse() {
        setBrowseOpen(true);
        browseTo(manualPath.trim() || (snap && snap.dshHome ? snap.dshHome : ''));
      }

      function chooseBrowse() {
        if (browseData && typeof browseData.path === 'string') setManualPath(browseData.path);
        setBrowseOpen(false);
      }

      if (snap === null) {
        return h('div', { className: 'mc-root' },
          h('div', { className: 'mc-scroll' },
            error !== '' ? h('div', { className: 'mc-err' }, error) : h('div', { className: 'mc-empty' }, '正在读取记忆汇流…'),
          ),
        );
      }

      var settings = snap.settings;
      var report = snap.report;
      var reportSources = {};
      if (report && Array.isArray(report.sources)) {
        for (var i = 0; i < report.sources.length; i += 1) reportSources[report.sources[i].id] = report.sources[i];
      }
      var entries = report && Array.isArray(report.entries) ? report.entries : [];
      var conflicts = report && Array.isArray(report.conflicts) ? report.conflicts : [];
      var configured = {};
      for (var si = 0; si < settings.sources.length; si += 1) {
        configured[String(settings.sources[si].path || '').replace(/\\/g, '/').toLowerCase()] = true;
      }
      var newCandidates = candidates.filter(function (c) {
        return !configured[String(c.path || '').replace(/\\/g, '/').toLowerCase()];
      });

      return h('div', { className: 'mc-root' },
        h('div', { className: 'mc-scroll' },
          h('div', null,
            h('h1', { className: 'mc-h1' }, '记忆汇流'),
            h('p', { className: 'mc-sub' }, '只读扫描本地记忆源，汇总差异；不修改源文件，不自动合并冲突。'),
          ),
          h('div', { className: 'mc-warn' }, '只扫描团队/个人记忆，不读取密钥、私有 bot/群组记忆；导入只写入本机记忆台。'),
          error !== '' ? h('div', { className: 'mc-err' }, error) : null,
          notice !== '' ? h('div', { className: 'mc-note' }, notice) : null,

          h('div', null,
            h('div', { className: 'mc-sechead' },
              h('div', { className: 'mc-sec' }, '定时扫描'),
              h('span', { className: 'mc-badge' }, settings.enabled ? '已开启' : '已关闭'),
            ),
            h('div', { className: 'mc-card' },
              h('div', { className: 'mc-row' },
                h('div', { className: 'mc-grow' },
                  h('div', { className: 'mc-title' }, '自动扫描'),
                  h('div', { className: 'mc-desc' }, 'DSH 关着时不扫描；下次启动后补一次。'),
                ),
                h(Toggle, {
                  on: settings.enabled,
                  disabled: busy !== '',
                  title: '自动扫描开关',
                  onClick: function () { void putSettings({ enabled: !settings.enabled }); },
                }),
              ),
              h('div', { className: 'mc-row' },
                h('div', { className: 'mc-grow' },
                  h('div', { className: 'mc-title' }, '间隔天数'),
                  h('div', { className: 'mc-desc' }, '上次：' + fmtTime(settings.lastScanAt) + ' · 下次：' + fmtTime(snap.nextScanAt)),
                ),
                h('input', {
                  className: 'mc-input',
                  type: 'number',
                  min: 1,
                  max: 365,
                  value: interval,
                  style: { width: '78px', flex: '0 0 auto' },
                  onChange: function (e) { setIntervalDays(e.target.value); },
                }),
                h('button', {
                  className: 'mc-btn',
                  type: 'button',
                  disabled: busy !== '',
                  onClick: function () { void putSettings({ intervalDays: Number(interval) }); },
                }, '保存间隔'),
              ),
              h('div', { className: 'mc-row' },
                h('div', { className: 'mc-grow' },
                  h('div', { className: 'mc-title' }, '立即扫描'),
                  h('div', { className: 'mc-desc' }, '只读生成报告，不改任何源文件。'),
                ),
                h('button', {
                  className: 'mc-btn mc-btnprimary',
                  type: 'button',
                  disabled: busy !== '',
                  onClick: scanNow,
                }, busy === 'scan' ? '扫描中…' : '立即扫描'),
              ),
            ),
          ),

          h('div', null,
            h('div', { className: 'mc-sechead' },
              h('div', { className: 'mc-sec' }, '扫描源'),
              h('span', { className: 'mc-badge' }, settings.sources.length + ' 个'),
            ),
            h('div', { className: 'mc-card' },
              settings.sources.length === 0
                ? h('div', { className: 'mc-empty' }, '还没有扫描源。可以从下面的自动探测结果添加，或手动选一个文件夹。')
                : settings.sources.map(function (source) {
                    var info = reportSources[source.id] || {};
                    var detail = info.error
                      ? info.error
                      : info.exists
                        ? (info.files || 0) + ' 个文件 / ' + (info.entries || 0) + ' 条'
                        : '未找到';
                    return h('div', { className: 'mc-row', key: source.id },
                      h('div', { className: 'mc-grow' },
                        h('div', { className: 'mc-title' }, source.label),
                        h('div', { className: 'mc-desc' }, (KIND_LABELS[source.kind] || source.kind) + ' · ' + source.path),
                        h('div', { className: 'mc-meta' }, detail),
                      ),
                      h('div', { className: 'mc-actions' },
                        h(Toggle, {
                          on: source.enabled !== false,
                          disabled: busy !== '',
                          title: '启用/停用此来源',
                          onClick: function () {
                            var next = settings.sources.map(function (s) {
                              return s.id === source.id ? Object.assign({}, s, { enabled: !(s.enabled !== false) }) : s;
                            });
                            void putSettings({ sources: next });
                          },
                        }),
                        h('button', {
                          className: 'mc-btn mc-btn-sm',
                          type: 'button',
                          disabled: busy !== '',
                          onClick: function () { removeSource(source.id); },
                        }, '移除'),
                      ),
                    );
                  }),
            ),

            h('div', { className: 'mc-sechead', style: { marginTop: '12px' } },
              h('div', { className: 'mc-sec' }, '自动探测到的来源'),
              h('span', { className: 'mc-badge' }, discovering ? '探测中…' : (newCandidates.length + ' 个可添加')),
            ),
            h('div', { className: 'mc-card' },
              h('div', { className: 'mc-row' },
                h('div', { className: 'mc-grow' },
                  h('div', { className: 'mc-desc' }, '自动检查 Claude Code、Codex、Pi、ZCode、Qoder、WorkBuddy、DS Bot 等常见位置；只检查目录和 .md 数量，不读正文。'),
                ),
                h('button', {
                  className: 'mc-btn',
                  type: 'button',
                  disabled: discovering,
                  onClick: function () { void discover(); },
                }, discovering ? '探测中…' : '重新探测'),
              ),
              newCandidates.length === 0
                ? h('div', { className: 'mc-empty' }, discovering ? '正在探测…' : '没有发现新的记忆目录；可以在下面手动选择。')
                : newCandidates.map(function (candidate) {
                    return h('div', { className: 'mc-row', key: candidate.id },
                      h('div', { className: 'mc-grow' },
                        h('div', { className: 'mc-title' }, candidate.label),
                        h('div', { className: 'mc-desc' }, candidate.path),
                        h('div', { className: 'mc-meta' }, (KIND_LABELS[candidate.kind] || candidate.kind) + ' · ' + (candidate.files || 0) + ' 个 .md 文件'),
                      ),
                      h('button', {
                        className: 'mc-btn mc-btnprimary mc-btn-sm',
                        type: 'button',
                        disabled: busy !== '',
                        onClick: function () {
                          addSource({ id: candidate.id, kind: candidate.kind, path: candidate.path, label: candidate.label, enabled: true });
                        },
                      }, '添加'),
                    );
                  }),
            ),

            h('div', { className: 'mc-sechead', style: { marginTop: '12px' } },
              h('div', { className: 'mc-sec' }, '手动选目录'),
            ),
            h('div', { className: 'mc-card' },
              h('div', { className: 'mc-row' },
                h('div', { className: 'mc-grow' },
                  h('div', { className: 'mc-title' }, '文件夹'),
                  h('div', { className: 'mc-desc' }, '先选类型，再选文件夹；显示名可以留空。'),
                  h('select', {
                    className: 'mc-select',
                    value: manualKind,
                    style: { marginTop: '8px', width: '100%' },
                    onChange: function (e) { setManualKind(e.target.value); },
                  }, KIND_OPTIONS.map(function (kind) {
                    return h('option', { key: kind, value: kind }, KIND_LABELS[kind] || kind);
                  })),
                  h('input', {
                    className: 'mc-input',
                    type: 'text',
                    placeholder: '显示名（可选）',
                    value: manualLabel,
                    style: { marginTop: '8px' },
                    onChange: function (e) { setManualLabel(e.target.value); },
                  }),
                  h('input', {
                    className: 'mc-input',
                    type: 'text',
                    placeholder: '文件夹路径，例如 C:\\Users\\你\\.claude\\projects\\某个项目\\memory',
                    value: manualPath,
                    style: { marginTop: '8px' },
                    onChange: function (e) { setManualPath(e.target.value); },
                  }),
                ),
              ),
              h('div', { className: 'mc-row' },
                h('div', { className: 'mc-grow' }),
                h('div', { className: 'mc-actions' },
                  h('button', {
                    className: 'mc-btn',
                    type: 'button',
                    disabled: busy !== '',
                    onClick: openBrowse,
                  }, '浏览目录'),
                  h('button', {
                    className: 'mc-btn mc-btnprimary',
                    type: 'button',
                    disabled: busy !== '',
                    onClick: addManual,
                  }, '添加这个目录'),
                ),
              ),
            ),
          ),

          h('div', null,
            h('div', { className: 'mc-sechead' },
              h('div', { className: 'mc-sec' }, '冲突与差异'),
              h('span', { className: 'mc-badge' }, report ? ('冲突 ' + conflicts.length) : '未扫描'),
            ),
            h('div', { className: 'mc-card' },
              report === null
                ? h('div', { className: 'mc-empty' }, '还没有报告，点“立即扫描”生成。')
                : conflicts.length === 0
                  ? h('div', { className: 'mc-empty' }, '没有发现同名冲突。')
                  : conflicts.map(function (item, idx) {
                    return h('div', { className: 'mc-row', key: 'c-' + idx },
                      h('div', { className: 'mc-grow' },
                        h('div', { className: 'mc-title' }, item.title),
                        h('div', { className: 'mc-desc' }, item.type === 'memory-desk'
                          ? (item.source + ' · ' + item.sourceFile + ' 与记忆台 ' + item.memoryFile + ' 同名但内容不同')
                          : (item.a.source + ' · ' + item.a.file + ' 与 ' + item.b.source + ' · ' + item.b.file + ' 同名但内容不同')),
                      ),
                    );
                  }),
            ),
          ),

          h('div', null,
            h('div', { className: 'mc-sechead' },
              h('div', { className: 'mc-sec' }, '扫描到的记忆'),
              h('span', { className: 'mc-badge' }, report ? (report.totals.entries + ' 条') : '—'),
            ),
            h('div', { className: 'mc-card' },
              entries.length === 0
                ? h('div', { className: 'mc-empty' }, '没有扫描到条目。')
                : entries.slice(0, 200).map(function (item, idx) {
                  return h('div', { className: 'mc-row', key: 'e-' + idx },
                    h('div', { className: 'mc-grow' },
                      h('div', { className: 'mc-title' }, item.title),
                      h('div', { className: 'mc-meta' }, item.sourceLabel + ' · ' + item.file),
                      h('div', { className: 'mc-desc' }, item.preview),
                    ),
                    h('span', { className: statusClass(item.status) }, statusLabel(item.status)),
                  );
                }),
            ),
          ),

          h('div', null,
            h('div', { className: 'mc-sechead' }, h('div', { className: 'mc-sec' }, '导入记忆包')),
            h('div', { className: 'mc-card' },
              h('div', { className: 'mc-row' },
                h('div', { className: 'mc-grow' },
                  h('div', { className: 'mc-title' }, '文件夹或 zip'),
                  h('div', { className: 'mc-desc' }, '需要 manifest.json 和 Markdown；同名同内容跳过，同名不同内容只报告。'),
                  h('input', {
                    className: 'mc-input',
                    type: 'text',
                    placeholder: 'D:\\...\\memory-pack.zip 或文件夹',
                    value: packPath,
                    style: { marginTop: '8px' },
                    onChange: function (e) { setPackPath(e.target.value); },
                  }),
                ),
              ),
              h('div', { className: 'mc-row' },
                h('div', { className: 'mc-grow' }),
                h('button', {
                  className: 'mc-btn mc-btnprimary',
                  type: 'button',
                  disabled: busy !== '',
                  onClick: importNow,
                }, busy === 'import' ? '导入中…' : '导入记忆包'),
              ),
            ),
          ),

          h('div', { className: 'mc-desc' }, '说明：扫描只读；导入只写本机记忆台；冲突不会自动处理。'),
        ),
        browseOpen
          ? h('div', {
              className: 'mc-modal-back',
              onMouseDown: function (e) {
                if (e.target === e.currentTarget) setBrowseOpen(false);
              },
            },
              h('div', { className: 'mc-modal' },
                h('div', { className: 'mc-modal-head' },
                  h('div', { className: 'mc-title' }, browseData ? browseData.path : '选择文件夹'),
                  h('button', {
                    className: 'mc-btn mc-btn-sm',
                    type: 'button',
                    onClick: function () { setBrowseOpen(false); },
                  }, '关闭'),
                ),
                h('div', { className: 'mc-desc', style: { padding: '8px 14px 0' } }, '点文件夹进入；点“选当前目录”填入路径框。'),
                browseError !== '' ? h('div', { className: 'mc-err' }, browseError) : null,
                h('div', { className: 'mc-dirs' },
                  browseBusy
                    ? h('div', { className: 'mc-empty' }, '读取中…')
                    : browseData === null
                      ? h('div', { className: 'mc-empty' }, '还没有读取到目录。')
                      : browseData.dirs.length === 0
                        ? h('div', { className: 'mc-empty' }, '这个文件夹里没有子文件夹。')
                        : browseData.dirs.map(function (dir) {
                            return h('button', {
                              className: 'mc-dir',
                              key: dir.path,
                              type: 'button',
                              onClick: function () { browseTo(dir.path); },
                            }, dir.name);
                          }),
                ),
                h('div', {
                  className: 'mc-actions',
                  style: { padding: '10px 14px', borderTop: '1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2))' },
                },
                  h('button', {
                    className: 'mc-btn',
                    type: 'button',
                    disabled: browseBusy || browseData === null || !browseData.parent,
                    onClick: function () { if (browseData && browseData.parent) browseTo(browseData.parent); },
                  }, '上一级'),
                  h('button', {
                    className: 'mc-btn mc-btnprimary',
                    type: 'button',
                    disabled: browseBusy || browseData === null,
                    onClick: chooseBrowse,
                  }, '选当前目录'),
                ),
              ),
            )
          : null,
      );
    }

    function apply(ctx) {
      var styleDispose = ensureStyle();

      var fiber = ctx.inject(['sidebarRightTabs'], function (sc) {
        var tabs = sc.sidebarRightTabs;
        if (tabs === undefined || typeof tabs.register !== 'function') {
          console.log('[dsh-memory-confluence] sidebarRightTabs 不可用，跳过标签页注册');
          return;
        }
        var effect = typeof sc.effect === 'function' ? sc.effect.bind(sc) : ctx.effect.bind(ctx);

        effect(function () {
          var off = tabs.register({
            id: TAB_ID,
            kind: TAB_KIND,
            title: function () { return '记忆汇流'; },
            guide: [{ id: TAB_ID, order: 31, title: function () { return '记忆汇流'; } }],
          });
          return function () {
            try { if (typeof off === 'function') off(); } catch (_) { /* 已注销 */ }
          };
        }, 'dsh-memory-confluence: tab type');

        var slots = sc.slots;
        if (slots === undefined || typeof slots.inject !== 'function') {
          console.log('[dsh-memory-confluence] slots 不可用，跳过面板注册');
          return;
        }

        effect(function () {
          return slots.inject('sidebar.right.pane.tab', function () {
            return slots.register({ name: 'sidebar.right.pane.tab', key: TAB_ID }, function () {
              return h(ConfluencePanel, null);
            });
          });
        }, 'dsh-memory-confluence: pane body');

        effect(function () {
          return slots.inject('sidebar.right.pane.tab.title', function () {
            return slots.register({ name: 'sidebar.right.pane.tab.title', key: TAB_ID }, function () {
              return h('span', null, '记忆汇流');
            });
          });
        }, 'dsh-memory-confluence: pane title');
      });

      var settingsFiber = ctx.inject(['slots'], function (sc) {
        var slots = sc.slots;
        if (slots === undefined || typeof slots.inject !== 'function') return;
        var effect = typeof sc.effect === 'function' ? sc.effect.bind(sc) : ctx.effect.bind(ctx);
        effect(function () {
          return slots.inject('settings.section', function () {
            return slots.register({
              name: 'settings.section',
              id: 'memory-confluence',
              order: 27,
              label: function () { return '记忆汇流'; },
            }, function () {
              return h(ConfluencePanel, null);
            });
          });
        }, 'dsh-memory-confluence: settings section');
      });

      return function () {
        var fibers = [fiber, settingsFiber];
        for (var i = 0; i < fibers.length; i += 1) {
          var f = fibers[i];
          try {
            if (f !== undefined && f !== null && typeof f.dispose === 'function') f.dispose();
          } catch (_) { /* 已销毁 */ }
        }
        if (typeof styleDispose === 'function') styleDispose();
      };
    }

    exports.apply = apply;
    exports.inject = ['slots'];
    exports.ConfluencePanel = ConfluencePanel;
    return module.exports;
  },
});
