'use strict';
'require view';
'require rpc';
'require view.vlucky.common as vlk';

const callGetConfig = rpc.declare({ object: 'vlucky', method: 'get_config' });
const callSetConfig = rpc.declare({
	object: 'vlucky', method: 'set_config',
	params: ['enabled', 'interval', 'access_key_id', 'access_key_secret', 'clear_secret', 'domain']
});
const callGetRecords = rpc.declare({ object: 'vlucky', method: 'get_records' });
const callSetRecords = rpc.declare({ object: 'vlucky', method: 'set_records', params: ['records'] });
const callSync = rpc.declare({ object: 'vlucky', method: 'sync' });
const callInterfaces = rpc.declare({ object: 'vlucky', method: 'get_interfaces' });
const callGetLog = rpc.declare({ object: 'vlucky', method: 'get_log' });

return view.extend({
	load() {
		return Promise.all([callGetConfig(), callGetRecords(), callInterfaces()]);
	},

	render(data) {
		const [cfg, rec, ifstate] = data;
		const root = vlk.header('Vlucky - 阿里云 IPv6 DDNS', 'ddns');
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
						out.textContent = (res && res.log)
							? res.log
							: '暂无日志：定时任务尚未执行，可点「立即同步」或等待下一次定时触发后再查看。';
					}).catch((e) => vlk.message('请求错误：' + e));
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
		const tbody = E('tbody', { 'id': 'vlk-rows' });
		const empty = E('p', { 'class': 'vlk-hint', 'id': 'vlk-empty' }, '暂无记录，点击「新增记录」创建。');

		const table = E('table', { 'class': 'vlk-table' }, [
			E('thead', {}, [E('tr', {}, [
				E('th', {}, '启用'), E('th', {}, '主机记录（RR）'),
				E('th', {}, 'IPv6 来源接口'), E('th', {}, '接口当前 IPv6'),
				E('th', {}, '后缀'), E('th', {}, '阿里云记录 ID'), E('th', {}, '')
			])]),
			tbody
		]);

		function updateEmpty() {
			empty.style.display = tbody.rows.length ? 'none' : '';
		}

		function findIface(name) {
			for (let info of ifaces)
				if (info.name === name)
					return info;
			return null;
		}

		function updateIpv6(tr) {
			const name = tr.querySelector('[name="interface"]').value;
			const cell = tr.querySelector('.vlk-ipv6');
			const info = findIface(name);
			const addrs = (info && info.ipv6) ? info.ipv6 : [];
			if (addrs.length) {
				cell.textContent = addrs.join('\n');
				cell.className = 'vlk-ipv6';
			} else {
				cell.textContent = '无 IPv6';
				cell.className = 'vlk-ipv6 vlk-ipv6-none';
			}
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
				updateIpv6(tr);
			}
			updateNoIpv6();
		}

		function addRow(r) {
			r = r || { rr: '', interface: '', suffix: '', record_id: '', enabled: '1' };
			const tr = E('tr');

			function cell(el, cls) {
				const td = E('td', cls ? { 'class': cls } : {});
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
			ifaceSel.onchange = () => updateIpv6(tr);
			cell(ifaceSel);

			cell(E('span', { 'class': 'vlk-ipv6' }), 'vlk-ipv6-cell');
			updateIpv6(tr);

			const suffix = vlk.input(r.suffix || '', 'vlk-suffix');
			suffix.name = 'suffix';
			cell(suffix);

			const rid = vlk.input(r.record_id || '', 'vlk-rid');
			rid.name = 'record_id';
			cell(rid);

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

		function save() {
			return callSetConfig(
				enabled.checked ? '1' : '0',
				interval.value,
				ak.value.trim(),
				sk.value,
				clearSk.checked ? '1' : '0',
				domain.value.trim()
			).then((res) => {
				if (!res || !res.ok) {
					vlk.message('配置保存失败');
					return false;
				}
				return callSetRecords(readRows()).then((r2) => {
					if (!r2 || !r2.ok) {
						vlk.message('记录保存失败');
						return false;
					}
					sk.value = '';
					clearSk.checked = false;
					vlk.message('已保存并生效。');
					return true;
				});
			}).catch((e) => {
				vlk.message('请求错误：' + e);
				return false;
			});
		}

		const records = vlk.section('DNS 解析记录', [
			E('p', { 'class': 'vlk-hint' },
				'主机记录（RR）即域名前缀，如 @、www、su02，与上方「域名」拼成完整域名；阿里云记录 ID 可在阿里云 DNS 控制台的记录列表查看。'),
			noIpv6,
			table, empty,
			E('div', { 'class': 'vlk-actions' }, [
				vlk.button('新增记录', '', () => addRow()),
				vlk.button('刷新接口', '', () => {
					callInterfaces().then((res) => {
						if (!res || !res.ok) return;
						ifaces = res.interfaces || [];
						refreshInterfaceUI();
					}).catch((e) => vlk.message('请求错误：' + e));
				}),
				vlk.button('保存并生效', 'cbi-button-action', () => save()),
				vlk.button('立即同步', 'cbi-button-positive', () => {
					vlk.message('正在同步...');
					save().then((ok) => {
						if (ok === false) return;
						return callSync().then((res) => {
							vlk.message((res && res.ok ? '[退出码 ' + res.code + ']\n' : '同步失败\n') + ((res && res.output) || ''));
						});
					}).catch((e) => vlk.message('请求错误：' + e));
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
