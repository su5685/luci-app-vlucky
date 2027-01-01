'use strict';
'require view';
'require rpc';
'require ui';
'require view.vlucky.common as vlk';

const callGetConfig = rpc.declare({ object: 'vlucky', method: 'get_config' });
const callSetConfig = rpc.declare({
	object: 'vlucky', method: 'set_config',
	params: ['enabled', 'interval', 'access_key_id', 'access_key_secret', 'clear_secret', 'domain'],
	reject: true
});
const callGetRecords = rpc.declare({ object: 'vlucky', method: 'get_records' });
const callSetRecords = rpc.declare({ object: 'vlucky', method: 'set_records', params: ['records'], reject: true });
const callSync = rpc.declare({ object: 'vlucky', method: 'sync', reject: true });
const callInterfaces = rpc.declare({ object: 'vlucky', method: 'get_interfaces' });
const callGetLog = rpc.declare({ object: 'vlucky', method: 'get_log', reject: true });
const callLookupRecord = rpc.declare({
	object: 'vlucky', method: 'lookup_record_id',
	params: ['rr', 'access_key_id', 'access_key_secret', 'domain'],
	reject: true
});

return view.extend({
	load() {
		return Promise.all([callGetConfig(), callGetRecords(), callInterfaces()]);
	},

	render(data) {
		const [cfg, rec, ifstate] = data;
		const root = vlk.header('Vlucky - 阿里云 IPv6 DDNS');
		let ifaces = (ifstate && ifstate.ok) ? (ifstate.interfaces || []) : [];
		const out = E('pre', { 'class': 'vlk-output', 'id': 'vlk-output' });

		/* 定时更新 */
		const enabled = E('input', { 'type': 'checkbox' });
		enabled.checked = cfg && cfg.enabled === '1';
		const interval = vlk.select(
			[['1', '1（每分钟，验证用）'], ['5', '5'], ['10', '10'], ['15', '15'], ['30', '30'], ['60', '60（每小时）']],
			(cfg && cfg.interval) || '10'
		);
		const timing = vlk.section('定时更新', [
			E('label', {}, [enabled, ' 开启定时更新']),
			E('div', { 'class': 'vlk-row' }, [
				E('label', {}, '更新间隔（分钟）'), interval,
				vlk.button('查看运行日志', '', () => {
					callGetLog().then((res) => {
						if (typeof res === 'number') {
							out.textContent = vlk.rpcStatus(res);
							return;
						}
						out.textContent = (res && res.log)
							? res.log
							: '暂无日志：定时任务尚未执行，可点「立即同步」或等待下一次定时触发后再查看。';
					}).catch((e) => vlk.message(vlk.rpcError(e)));
				})
			]),
			E('p', { 'class': 'vlk-hint' }, '按所选间隔自动同步：1 分钟对应 * * * * *，10 分钟对应 */10 * * * *，60 分钟对应 0 * * * *。任务写入 /etc/crontabs/root 的 vlucky 标记块；每次定时或手动执行都会追加写入 /tmp/vlucky-ddns.log，可点「查看运行日志」或 SSH 执行 cat /tmp/vlucky-ddns.log 查看。')
		]);

		/* 凭据 */
		const ak = vlk.input((cfg && cfg.access_key_id) || '');
		const sk = E('input', {
			'type': 'password',
			'placeholder': (cfg && cfg.has_secret) ? '已保存（留空保持原值）' : '请输入 AccessKey Secret'
		});
		const domain = vlk.input((cfg && cfg.domain) || '');
		const clearSk = E('input', { 'type': 'checkbox' });

		const creds = vlk.section('阿里云 DNS 凭据', [
			E('div', { 'class': 'vlk-row' }, [E('label', {}, 'AccessKey ID'), ak]),
			E('div', { 'class': 'vlk-row' }, [E('label', {}, 'AccessKey Secret'), sk]),
			E('div', { 'class': 'vlk-row' }, [E('label', {}, '域名'), domain]),
			E('label', {}, [clearSk, ' 清除已保存的 AccessKey Secret'])
		]);

		/* 记录表 */
		const tbody = E('tbody');
		const empty = E('p', { 'class': 'vlk-hint' }, '暂无记录，点击「新增记录」创建。');

		const table = E('table', { 'class': 'vlk-table' }, [
			E('thead', {}, [E('tr', {}, [
				E('th', {}, '启用'), E('th', {}, '主机记录（RR）'),
				E('th', {}, 'IPv6 来源接口'),
				E('th', {}, '后缀'), E('th', {}, '阿里云记录 ID'), E('th', {}, '')
			])]),
			tbody
		]);

		function updateEmpty() {
			empty.style.display = tbody.rows.length ? 'none' : '';
		}

		function fillIfaceSelect(sel, selected) {
			while (sel.firstChild)
				sel.removeChild(sel.firstChild);

			let found = false;
			for (let info of ifaces) {
				const addrs = info.ipv6 || [];
				const label = addrs.length
					? info.name + ' - ' + addrs[0] + (addrs.length > 1 ? ' (+' + (addrs.length - 1) + ')' : '')
					: info.name + '（无 IPv6）';
				const op = E('option', { 'value': info.name }, label);
				sel.appendChild(op);
				if (info.name === selected)
					found = true;
			}
			if (selected && !found)
				sel.appendChild(E('option', { 'value': selected }, selected + '（接口不存在）'));

			sel.value = selected || '';
		}

		const noIpv6 = E('p', { 'class': 'vlk-hint' },
			'未检测到全局 IPv6 地址：请确认路由器已获取到 IPv6 前缀（如光猫/上级路由已下发），或点「刷新接口」重试。');

		function updateNoIpv6() {
			let any = false;
			for (let info of ifaces)
				if (info.ipv6 && info.ipv6.length)
					any = true;
			noIpv6.style.display = any ? 'none' : '';
		}

		function refreshInterfaceUI() {
			for (let i = 0; i < tbody.rows.length; i++) {
				const tr = tbody.rows[i];
				const sel = tr.querySelector('[name="interface"]');
				fillIfaceSelect(sel, sel.value);
			}
			updateNoIpv6();
		}

		function addRow(r) {
			r = r || { rr: '', interface: '', suffix: '', record_id: '', enabled: '1' };
			const tr = E('tr');

			function cell(el) {
				const td = E('td');
				td.appendChild(el);
				tr.appendChild(td);
			}

			const en = vlk.select([['1', '是'], ['0', '否']], r.enabled === '1' ? '1' : '0');
			en.name = 'enabled';
			cell(en);

			const rr = vlk.input(r.rr || '');
			rr.name = 'rr';
			cell(rr);

			const ifaceSel = E('select', { 'class': 'vlk-iface' });
			ifaceSel.name = 'interface';
			fillIfaceSelect(ifaceSel, r.interface || '');
			cell(ifaceSel);

			const suffix = vlk.input(r.suffix || '', 'vlk-suffix');
			suffix.name = 'suffix';
			cell(suffix);

			const rid = vlk.input(r.record_id || '', 'vlk-rid');
			rid.name = 'record_id';
			cell(E('div', { 'class': 'vlk-ridbox' }, [
				rid,
				vlk.button('查询ID', 'vlk-mini', () => lookupId(tr))
			]));

			cell(vlk.button('X', 'cbi-button-negative', () => {
				tbody.removeChild(tr);
				updateEmpty();
			}));

			tbody.appendChild(tr);
			updateEmpty();
		}

		function readRows() {
			const result = [];
			for (let i = 0; i < tbody.rows.length; i++) {
				const tr = tbody.rows[i];
				result.push({
					enabled: tr.querySelector('[name="enabled"]').value,
					rr: tr.querySelector('[name="rr"]').value.trim(),
					interface: tr.querySelector('[name="interface"]').value.trim(),
					suffix: tr.querySelector('[name="suffix"]').value.trim(),
					record_id: tr.querySelector('[name="record_id"]').value.trim()
				});
			}
			return result;
		}

		function validateRows(rows) {
			for (let i = 0; i < rows.length; i++) {
				const r = rows[i], n = i + 1;
				if (!r.rr)
					return '第 ' + n + ' 行：请填写主机记录（RR）';
				if (!r.interface)
					return '第 ' + n + ' 行：请选择 IPv6 来源接口';
				if (!r.record_id)
					return '第 ' + n + ' 行：缺少阿里云记录 ID，可点该行的「查询ID」自动获取，或在阿里云 DNS 控制台查看';
				if (/\s/.test(r.rr) || /\s/.test(r.record_id))
					return '第 ' + n + ' 行：主机记录或记录 ID 含有空白字符';
			}
			return '';
		}

		function lookupId(tr) {
			const rr = tr.querySelector('[name="rr"]').value.trim();
			if (!rr) {
				vlk.message('请先填写该行的主机记录（RR），再点「查询ID」。');
				return;
			}
			vlk.message('正在查询 RR=' + rr + ' 的 AAAA 解析记录...');
			callLookupRecord(rr, ak.value.trim(), sk.value.trim(), domain.value.trim()).then((res) => {
				if (typeof res === 'number') {
					vlk.message(vlk.rpcStatus(res));
					return;
				}
				if (!res || !res.ok) {
					let msg = (res && res.message) ? res.message : '';
					if (!msg) {
						try {
							msg = '查询记录 ID 失败（RPC 返回异常：' + JSON.stringify(res) + '）';
						} catch (e) {
							msg = '查询记录 ID 失败（RPC 返回异常：' + res + '）';
						}
					}
					vlk.message(msg);
					return;
				}
				let list = res.records || [];
				const rid = tr.querySelector('[name="record_id"]');
				// 只保留主机记录（RR）与当前行一致的结果，兼容旧版未按 EXACT 过滤的返回
				const matched = list.filter((rec) => !rec.rr || rec.rr.toLowerCase() === rr.toLowerCase());
				if (matched.length)
					list = matched;
				if (list.length === 0) {
					vlk.message('未找到 RR=' + rr + ' 的 AAAA 解析记录');
					return;
				}
				if (list.length === 1) {
					rid.value = list[0].record_id;
					vlk.message('已填入记录 ID：' + list[0].record_id + '（RR=' + (list[0].rr || rr) + '，当前值：' + list[0].value + '）');
					return;
				}
				const rows = [];
				for (let rec of list) {
					rows.push(E('tr', {}, [
						E('td', {}, rec.record_id),
						E('td', {}, rec.rr || '-'),
						E('td', {}, rec.domain || '-'),
						E('td', { 'class': 'vlk-ipv6' }, rec.value),
						E('td', {}, rec.line || '-'),
						E('td', {}, rec.status === 'ENABLE' ? '启用' : (rec.status || '-')),
						E('td', {}, vlk.button('选用', 'cbi-button-action vlk-mini', () => {
							rid.value = rec.record_id;
							ui.hideModal();
							vlk.message('已填入记录 ID：' + rec.record_id + '（RR=' + (rec.rr || rr) + '）');
						}))
					]));
				}
				ui.showModal('选择解析记录（RR=' + rr + '）', [
					E('p', {}, '查询到多条 AAAA 记录，请根据主机记录（RR）、完整域名和当前值选择要绑定的那一条：'),
					E('table', { 'class': 'vlk-table' }, [
						E('thead', {}, [E('tr', {}, [
							E('th', {}, '记录 ID'), E('th', {}, '主机记录（RR）'), E('th', {}, '完整域名'),
							E('th', {}, '当前值'), E('th', {}, '线路'), E('th', {}, '状态'), E('th', {}, '')
						])]),
						E('tbody', {}, rows)
					]),
					E('div', { 'class': 'vlk-actions' }, [
						vlk.button('取消', '', () => ui.hideModal())
					])
				]);
			}).catch((e) => {
				vlk.message(vlk.rpcError(e));
			});
		}

		function save() {
			const rows = readRows();
			const err = validateRows(rows);
			if (err) {
				vlk.message('保存失败：' + err);
				return Promise.resolve(false);
			}
			if (clearSk.checked && sk.value.trim() !== '') {
				vlk.message('保存失败：请勿同时填写新的 AccessKey Secret 并勾选「清除已保存的 AccessKey Secret」，二选一。');
				return Promise.resolve(false);
			}
			return callSetConfig(
				enabled.checked ? '1' : '0',
				interval.value,
				ak.value.trim(),
				sk.value.trim(),
				clearSk.checked ? '1' : '0',
				domain.value.trim()
			).then((res) => {
				if (typeof res === 'number') {
					vlk.message(vlk.rpcStatus(res));
					return false;
				}
				if (!res || !res.ok) {
					vlk.message((res && res.message) || '配置保存失败');
					return false;
				}
				const hasSecret = !!res.has_secret;
				return callSetRecords(rows).then((r2) => {
					if (typeof r2 === 'number') {
						vlk.message(vlk.rpcStatus(r2));
						return false;
					}
					if (!r2 || !r2.ok) {
						vlk.message((r2 && r2.message) || '记录保存失败');
						return false;
					}
					sk.value = '';
					sk.placeholder = hasSecret ? '已保存（留空保持原值）' : '请输入 AccessKey Secret';
					clearSk.checked = false;
					vlk.message('已保存并生效。');
					return true;
				});
			}).catch((e) => {
				vlk.message(vlk.rpcError(e));
				return false;
			});
		}

		const records = vlk.section('DNS 解析记录', [
			E('p', { 'class': 'vlk-hint' },
				'主机记录（RR）即域名前缀，如 @、www、su02，与上方「域名」拼成完整域名。每条记录都必须绑定阿里云记录 ID（修改解析接口的必需参数）：填好 RR、接口和凭据后，点该行「查询ID」即可自动查询并填入；也可在阿里云 DNS 控制台的解析设置中查看记录 ID。'),
			noIpv6,
			table, empty,
			E('div', { 'class': 'vlk-actions' }, [
				vlk.button('新增记录', '', () => addRow()),
				vlk.button('刷新接口', '', () => {
					callInterfaces().then((res) => {
						if (!res || !res.ok) return;
						ifaces = res.interfaces || [];
						refreshInterfaceUI();
					}).catch((e) => vlk.message(vlk.rpcError(e)));
				}),
				vlk.button('保存并生效', 'cbi-button-action', () => save()),
				vlk.button('立即同步', 'cbi-button-positive', () => {
					vlk.message('正在同步...');
					save().then((ok) => {
						if (ok === false) return;
						return callSync().then((res) => {
							if (typeof res === 'number') {
								vlk.message(vlk.rpcStatus(res));
								return;
							}
							const code = (res && res.code != null) ? res.code : '?';
							vlk.message((res && res.ok ? '同步成功（退出码 ' + code + '）\n' : '同步失败（退出码 ' + code + '）\n') + ((res && res.output) || ''));
						}).catch((e) => vlk.message(vlk.rpcError(e)));
					}).catch((e) => vlk.message(vlk.rpcError(e)));
				})
			]),
			out
		]);

		root.appendChild(timing);
		root.appendChild(creds);
		root.appendChild(records);

		for (let r of ((rec && rec.records) || []))
			addRow(r);
		updateEmpty();
		updateNoIpv6();

		return root;
	}
});
