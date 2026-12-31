'use strict';
'require view';
'require rpc';
'require view.vlucky.common as vlk';

const callGet = rpc.declare({ object: 'vlucky', method: 'get_connlimit' });
const callSet = rpc.declare({
	object: 'vlucky', method: 'set_connlimit',
	params: ['enabled', 'limit', 'subnets']
});

return view.extend({
	load() {
		return callGet();
	},

	render(data) {
		const root = vlk.header('Vlucky - UDP 连接数限制', 'connlimit');
		const status = E('p', { 'class': 'vlk-hint', 'id': 'vlk-status' });
		const enabled = E('input', { 'type': 'checkbox' });
		const limit = E('input', { 'type': 'number', 'min': '1', 'max': '100000', 'value': '80' });
		const tbody = E('tbody', { 'id': 'vlk-cl-rows' });
		const empty = E('p', { 'class': 'vlk-hint', 'id': 'vlk-cl-empty' }, '尚未配置网段，请添加，例如 192.168.1.0/24');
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
			enabled.checked = res.enabled === '1';
			limit.value = res.limit || '80';
			while (tbody.firstChild)
				tbody.removeChild(tbody.firstChild);
			for (let s of (res.subnets || []))
				addRow(s);
			updateEmpty();
			if (res.enabled !== '1')
				status.textContent = '规则未生效：UDP 连接数限制已关闭。';
			else if (!res.subnets || !res.subnets.length)
				status.textContent = '规则未生效：已启用但未设置受限网段，请至少添加一个 IPv4 CIDR 网段。';
			else if (res.active)
				status.textContent = '规则已生效：/etc/nftables.d/connlimit-rule.nft';
			else
				status.textContent = '规则未生效：未找到规则文件，请点击「保存并生效」并检查 fw4 check 输出。';
		}

		function save() {
			const subnets = readRows();
			const invalid = subnets.filter((s) => !/^(\d{1,3}\.){3}\d{1,3}\/\d{1,2}$/.test(s));
			if (invalid.length) {
				vlk.message('网段格式错误：' + invalid.join(', '));
				return;
			}
			const n = parseInt(limit.value, 10);
			if (!n || n < 1 || n > 100000) {
				vlk.message('连接数上限需在 1 到 100000 之间');
				return;
			}
			if (enabled.checked && !subnets.length) {
				vlk.message('请先添加至少一个受限网段（IPv4 CIDR），再保存并生效。');
				return;
			}

			callSet(enabled.checked ? '1' : '0', String(n), subnets).then((res) => {
				if (typeof res === 'number') {
					const labels = {
						2: '参数无效', 3: '后端方法不存在（请重启 rpcd）',
						5: '后端无返回数据', 6: '权限不足', 9: '后端执行异常（请查看 logread -e rpcd）'
					};
					vlk.message('应用失败：RPC 状态码 ' + res + '（' + (labels[res] || '未知错误') + '）');
					return callGet().then(apply);
				}
				const msg = (res && res.message) || (res && res.ok ? '' : '无错误输出，退出码 ' + (res && res.code));
				let prefix = '应用失败。\n';
				if (res && res.ok)
					prefix = '已生效。\n';
				else if (res && res.saved_subnets && res.saved_subnets.length === subnets.length)
					prefix = '网段已写入配置，但防火墙应用失败。\n';
				else if (res && res.code === 0)
					prefix = '配置已保存。\n';
				vlk.message(prefix + msg);
				return callGet().then(apply);
			}).catch((e) => vlk.message('请求错误：' + e));
		}

		root.appendChild(vlk.section('当前状态', [
			status,
			E('p', { 'class': 'vlk-hint' }, '需要 firewall4 和 kmod-nft-connlimit，且必须至少配置一个受限网段。仅限制 FORWARD 方向的 UDP 连接；LAN 访问路由器本机不受影响。')
		]));

		root.appendChild(vlk.section('限制设置', [
			E('label', {}, [enabled, ' 启用 UDP 连接数限制']),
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
				vlk.button('保存并生效', 'cbi-button-action', save)
			]),
			out
		]));

		apply(data);
		return root;
	}
});
