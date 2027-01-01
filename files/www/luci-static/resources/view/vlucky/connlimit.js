'use strict';
'require view';
'require rpc';
'require view.vlucky.common as vlk';

const callGet = rpc.declare({ object: 'vlucky', method: 'get_connlimit' });
const callSet = rpc.declare({
	object: 'vlucky', method: 'set_connlimit',
	params: ['limit', 'subnets'],
	reject: true
});
const callDisable = rpc.declare({ object: 'vlucky', method: 'disable_connlimit', reject: true });

function validCidr(s) {
	const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/.exec(s);
	if (!m)
		return false;
	for (let i = 1; i <= 4; i++)
		if (+m[i] > 255)
			return false;
	return +m[5] <= 32;
}

return view.extend({
	load() {
		return callGet();
	},

	render(data) {
		const root = vlk.header('Vlucky - UDP 连接数限制');
		const status = E('p', { 'class': 'vlk-hint' });
		const limit = E('input', { 'type': 'number', 'min': '1', 'max': '100000', 'value': '80' });
		const tbody = E('tbody');
		const empty = E('p', { 'class': 'vlk-hint' }, '尚未配置网段，请添加，例如 192.168.1.0/24');
		const out = E('pre', { 'class': 'vlk-output', 'id': 'vlk-output' });

		function updateEmpty() {
			empty.style.display = tbody.rows.length ? 'none' : '';
		}

		function addRow(value) {
			const tr = E('tr');
			const inp = vlk.input(value || '', '', '192.168.1.0/24');
			inp.name = 'subnet';
			const td1 = E('td');
			td1.appendChild(inp);
			tr.appendChild(td1);

			const td2 = E('td');
			td2.appendChild(vlk.button('X', 'cbi-button-negative', () => {
				tbody.removeChild(tr);
				updateEmpty();
			}));
			tr.appendChild(td2);

			tbody.appendChild(tr);
			updateEmpty();
		}

		function readRows() {
			const list = [];
			for (let i = 0; i < tbody.rows.length; i++) {
				const v = tbody.rows[i].querySelector('[name="subnet"]').value.trim();
				if (v)
					list.push(v);
			}
			return list;
		}

		function apply(res) {
			if (typeof res === 'number') {
				status.textContent = vlk.rpcStatus(res);
				return;
			}
			if (!res || !res.ok)
				return;
			limit.value = res.limit || '80';
			while (tbody.firstChild)
				tbody.removeChild(tbody.firstChild);
			for (let s of (res.subnets || []))
				addRow(s);
			updateEmpty();
			status.textContent = res.active
				? '规则已生效：/etc/nftables.d/connlimit-rule.nft（上限 ' + (res.limit || '80') + '，网段 ' + (res.subnets || []).join(', ') + '）'
				: '规则未生效：当前没有连接数限制，填写上限与网段后点「保存并生效」。';
		}

		function save() {
			const rows = readRows();
			const invalid = rows.filter((s) => !validCidr(s));
			if (invalid.length) {
				vlk.message('网段格式错误：' + invalid.join(', '));
				return;
			}
			// 相同网段自动去重
			const seen = {};
			const subnets = [];
			for (let s of rows) {
				if (seen[s])
					continue;
				seen[s] = true;
				subnets.push(s);
			}
			const n = parseInt(limit.value, 10);
			if (!n || n < 1 || n > 100000) {
				vlk.message('连接数上限需在 1 到 100000 之间');
				return;
			}
			if (!subnets.length) {
				vlk.message('请先添加至少一个受限网段（IPv4 CIDR），再点「保存并生效」。');
				return;
			}

			callSet(String(n), subnets.join(',')).then((res) => {
				if (typeof res === 'number') {
					vlk.message(vlk.rpcStatus(res));
					return callGet().then(apply);
				}
				const msg = (res && res.message) || '';
				vlk.message((res && res.ok ? '已生效。\n' : '应用失败。' + (msg ? '' : '（后端无输出，请查看 logread -e rpcd）') + '\n') + msg);
				return callGet().then(apply);
			}).catch((e) => vlk.message(vlk.rpcError(e)));
		}

		function disable() {
			callDisable().then((res) => {
				if (typeof res === 'number') {
					vlk.message(vlk.rpcStatus(res));
					return callGet().then(apply);
				}
				const msg = (res && res.message) || '';
				vlk.message((res && res.ok ? '已关闭限制并重启防火墙。\n' : '关闭失败。' + (msg ? '' : '（后端无输出，请查看 logread -e rpcd）') + '\n') + msg);
				return callGet().then(apply);
			}).catch((e) => vlk.message(vlk.rpcError(e)));
		}

		root.appendChild(vlk.section('当前状态', [
			status,
			E('p', { 'class': 'vlk-hint' }, '需要 firewall4 和 kmod-nft-connlimit。仅限制 FORWARD 方向的 UDP 连接；LAN 访问路由器本机不受影响。')
		]));

		root.appendChild(vlk.section('限制设置', [
			E('div', { 'class': 'vlk-row' }, [E('label', {}, '每 IP 最大 UDP 连接数'), limit]),
			E('p', { 'class': 'vlk-hint' }, '按转发方向的新建 UDP 连接、以每个源 IP 单独计数。')
		]));

		root.appendChild(vlk.section('受限网段（IPv4 CIDR）', [
			E('table', { 'class': 'vlk-table' }, [
				E('thead', {}, [E('tr', {}, [E('th', {}, '网段'), E('th', {}, '')])]),
				tbody
			]),
			empty,
			E('div', { 'class': 'vlk-actions' }, [
				vlk.button('新增网段', '', () => addRow()),
				vlk.button('保存并生效', 'cbi-button-action', save),
				vlk.button('关闭并生效', 'cbi-button-negative', disable)
			]),
			E('p', { 'class': 'vlk-hint' }, '「保存并生效」会先删除原有网段与规则，再按当前填写的内容重新生成并重启防火墙；「关闭并生效」删除规则并重启防火墙。'),
			out
		]));

		apply(data);
		return root;
	}
});
