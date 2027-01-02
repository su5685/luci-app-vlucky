'use strict';
'require view';
'require rpc';
'require view.vlucky.common as vlk';

const callGet = rpc.declare({ object: 'vlucky', method: 'get_connlimit', reject: true });
const callSet = rpc.declare({
	object: 'vlucky', method: 'set_connlimit',
	params: ['limit', 'subnets'],
	reject: true
});
const callDisable = rpc.declare({ object: 'vlucky', method: 'disable_connlimit', reject: true });
const callStats = rpc.declare({ object: 'vlucky', method: 'connlimit_stats', reject: true });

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
				const msg = (res && res.message) || '';
				vlk.message((res && res.ok ? '已生效。\n' : '应用失败。' + (msg ? '' : '（后端无输出，请查看 logread -e rpcd）') + '\n') + msg);
				return callGet().then(apply);
			}).catch((e) => vlk.message(vlk.rpcError(e)));
		}

		function disable() {
			callDisable().then((res) => {
				const msg = (res && res.message) || '';
				vlk.message((res && res.ok ? '已关闭限制并重启防火墙。\n' : '关闭失败。' + (msg ? '' : '（后端无输出，请查看 logread -e rpcd）') + '\n') + msg);
				return callGet().then(apply);
			}).catch((e) => vlk.message(vlk.rpcError(e)));
		}

		function fmtBytes(n) {
			n = +n || 0;
			if (n < 1024)
				return n + ' B';
			if (n < 1048576)
				return (n / 1024).toFixed(2) + ' KB';
			if (n < 1073741824)
				return (n / 1048576).toFixed(2) + ' MB';
			return (n / 1073741824).toFixed(2) + ' GB';
		}

		function queryStats() {
			callStats().then((res) => {
				if (!res || !res.ok) {
					out.textContent = '查询拦截失败：' + ((res && res.message) || '未知错误');
					return;
				}
				const packets = +res.packets || 0;
				const bytes = +res.bytes || 0;
				const lines = [
					'拦截统计（自防火墙上次重载起）：',
					'已拦截数据包：' + packets + ' 个',
					'已拦截流量：' + fmtBytes(bytes) + '（' + bytes + ' 字节）'
				];
				if (packets === 0)
					lines.push('提示：计数为 0 可能是尚未触发拦截，或规则保存、防火墙重载、路由器重启后计数已清零。');
				out.textContent = lines.join('\n');
			}).catch((e) => {
				out.textContent = vlk.rpcError(e);
			});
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
				vlk.button('关闭并生效', 'cbi-button-negative', disable),
				vlk.button('查询拦截', '', queryStats)
			]),
			E('p', { 'class': 'vlk-hint' }, '「保存并生效」会先删除原有网段与规则，再按当前填写的内容重新生成并重启防火墙；「关闭并生效」删除规则并重启防火墙；「查询拦截」读取规则计数器，显示自防火墙上次重载以来拦截的数据包数与流量（保存规则、重启防火墙或路由器后会清零）。'),
			out
		]));

		apply(data);
		return root;
	}
});
