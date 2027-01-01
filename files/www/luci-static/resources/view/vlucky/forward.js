'use strict';
'require view';
'require rpc';
'require view.vlucky.common as vlk';

const callGet = rpc.declare({ object: 'vlucky', method: 'get_forward' });
const callSet = rpc.declare({ object: 'vlucky', method: 'set_forward', params: ['rules'], reject: true });
const callClear = rpc.declare({ object: 'vlucky', method: 'clear_forward', reject: true });

return view.extend({
	load() {
		return callGet();
	},

	render(data) {
		const root = vlk.header('Vlucky - 端口转发（socat）');
		const status = E('p', { 'class': 'vlk-hint' });
		const tbody = E('tbody');
		const empty = E('p', { 'class': 'vlk-hint' }, '暂无转发规则，点击「新增转发」创建。');
		const out = E('pre', { 'class': 'vlk-output', 'id': 'vlk-output' });

		function updateEmpty() {
			empty.style.display = tbody.rows.length ? 'none' : '';
		}

		function addRow(rule) {
			rule = rule || { enabled: '1', listen_port: '', proto: 'tcp', target_ip: '', target_port: '' };
			const tr = E('tr');

			function cell(el) {
				const td = E('td');
				td.appendChild(el);
				tr.appendChild(td);
			}

			const en = vlk.select([['1', '是'], ['0', '否']], rule.enabled === '1' ? '1' : '0');
			en.name = 'enabled';
			cell(en);

			const lp = vlk.input(rule.listen_port || '', 'vlk-port', '5555');
			lp.name = 'listen_port';
			cell(lp);

			const pr = vlk.select([['tcp', 'TCP'], ['udp', 'UDP']], rule.proto === 'udp' ? 'udp' : 'tcp');
			pr.name = 'proto';
			cell(pr);

			const ip = vlk.input(rule.target_ip || '', 'vlk-ip', '192.168.10.225');
			ip.name = 'target_ip';
			cell(ip);

			const tp = vlk.input(rule.target_port || '', 'vlk-port', '3389');
			tp.name = 'target_port';
			cell(tp);

			cell(vlk.button('X', 'cbi-button-negative', () => {
				tbody.removeChild(tr);
				updateEmpty();
			}));

			tbody.appendChild(tr);
			updateEmpty();
		}

		function apply(res) {
			if (typeof res === 'number') {
				status.style.whiteSpace = 'pre-line';
				status.textContent = vlk.rpcStatus(res);
				return;
			}
			if (!res || !res.ok)
				return;
			while (tbody.firstChild)
				tbody.removeChild(tbody.firstChild);
			for (let r of (res.rules || []))
				addRow(r);
			updateEmpty();

			const lines = [];
			lines.push(res.active
				? '防火墙放行规则已生效（fw4 通信规则，端口已在 input 链放行）'
				: '当前无生效的防火墙规则（没有启用的转发）');
			lines.push(res.socat > 0
				? 'socat 进程：运行中（' + res.socat + ' 个）'
				: 'socat 进程：未运行，请检查 /etc/init.d/vlucky-forward status');
			const addrs = res.global_ipv6 || [];
			if (addrs.length)
				lines.push('路由器全局 IPv6：' + addrs[0] + (addrs.length > 1 ? ' 等 ' + addrs.length + ' 个' : ''));
			else
				lines.push('路由器未检测到全局 IPv6：外部无法通过 IPv6 访问本转发，请先开通 IPv6。');

			status.style.whiteSpace = 'pre-line';
			status.textContent = lines.join('\n');
		}

		function save() {
			const rules = [];
			const seen = {};

			for (let i = 0; i < tbody.rows.length; i++) {
				const tr = tbody.rows[i];
				const en = tr.querySelector('[name="enabled"]').value;
				const lp = tr.querySelector('[name="listen_port"]').value.trim();
				const pr = tr.querySelector('[name="proto"]').value;
				const ip = tr.querySelector('[name="target_ip"]').value.trim();
				const tp = tr.querySelector('[name="target_port"]').value.trim();

				if (!lp && !ip && !tp)
					continue;
				if (!/^\d+$/.test(lp) || +lp < 1 || +lp > 65535) {
					vlk.message('IPv6 监听端口无效：' + lp);
					return;
				}
				if (!/^\d+$/.test(tp) || +tp < 1 || +tp > 65535) {
					vlk.message('目标端口无效：' + tp);
					return;
				}
				if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(ip) || ip.split('.').some((n) => +n > 255)) {
					vlk.message('目标 IPv4 无效：' + ip);
					return;
				}
				const key = pr + ':' + lp;
				if (seen[key]) {
					vlk.message('监听端口重复：' + lp + '（' + pr + '）');
					return;
				}
				seen[key] = true;

				rules.push({
					enabled: en,
					listen_port: lp,
					proto: pr,
					target_ip: ip,
					target_port: tp
				});
			}

			callSet(rules).then((res) => {
				if (typeof res === 'number') {
					vlk.message(vlk.rpcStatus(res));
					return callGet().then(apply);
				}
				const msg = (res && res.message) || '';
				vlk.message((res && res.ok ? '已生效。\n' : '应用失败。' + (msg ? '' : '（后端无输出，请查看 logread -e rpcd）') + '\n') + msg);
				return callGet().then(apply);
			}).catch((e) => vlk.message(vlk.rpcError(e)));
		}

		function clearAll() {
			if (!window.confirm('将清空已保存的所有端口转发规则，并停止 socat 进程、删除 firewall4 放行规则。\n\n此操作不可撤销，确定继续？'))
				return;

			callClear().then((res) => {
				if (typeof res === 'number') {
					vlk.message(vlk.rpcStatus(res));
					return callGet().then(apply);
				}
				const msg = (res && res.message) || '';
				vlk.message((res && res.ok ? '已清空旧转发。\n' : '清空失败。' + (msg ? '' : '（后端无输出，请查看 logread -e rpcd）') + '\n') + msg);
				return callGet().then(apply);
			}).catch((e) => vlk.message(vlk.rpcError(e)));
		}

		root.appendChild(vlk.section('当前状态', [
			status,
			E('p', { 'class': 'vlk-hint' }, '通过 socat 将路由器 IPv6 端口转发到内网 IPv4 主机。保存时自动增减 firewall4 入站放行规则。')
		]));

		root.appendChild(vlk.section('转发规则', [
			E('table', { 'class': 'vlk-table' }, [
				E('thead', {}, [E('tr', {}, [
					E('th', {}, '启用'), E('th', {}, 'IPv6 监听端口'),
					E('th', {}, '协议'), E('th', {}, '目标 IPv4'),
					E('th', {}, '目标端口'), E('th', {}, '')
				])]),
				tbody
			]),
			empty,
			E('div', { 'class': 'vlk-actions' }, [
				vlk.button('新增转发', '', () => addRow()),
				vlk.button('保存并生效', 'cbi-button-action', save),
				vlk.button('清空旧转发', 'cbi-button-negative', clearAll)
			]),
			out
		]));

		apply(data);
		return root;
	}
});
