'use strict';
'require view';
'require rpc';
'require view.vlucky.common as vlk';

const callGet = rpc.declare({ object: 'vlucky', method: 'get_wol' });
const callSet = rpc.declare({ object: 'vlucky', method: 'set_wol', params: ['devices'], reject: true });
const callWake = rpc.declare({ object: 'vlucky', method: 'wake', params: ['mac', 'interface'], reject: true });

return view.extend({
	load() {
		return callGet();
	},

	render(data) {
		const root = vlk.header('Vlucky - 网络唤醒（etherwake）');
		const crontab = E('pre', { 'class': 'vlk-output' });
		const tbody = E('tbody');
		const empty = E('p', { 'class': 'vlk-hint' }, '暂无设备，点击「新增设备」创建。');
		const out = E('pre', { 'class': 'vlk-output', 'id': 'vlk-output' });

		function updateEmpty() {
			empty.style.display = tbody.rows.length ? 'none' : '';
		}

		function wakeRow(tr) {
			const mac = tr.querySelector('[name="mac"]').value.trim();
			const iface = tr.querySelector('[name="interface"]').value.trim() || 'br-lan';
			if (!/^([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}$/.test(mac)) {
				vlk.message('MAC 地址无效：' + mac);
				return;
			}
			vlk.message('正在通过 ' + iface + ' 唤醒 ' + mac + ' ...');
			callWake(mac, iface).then((res) => {
				if (typeof res === 'number') {
					vlk.message(vlk.rpcStatus(res));
					return;
				}
				vlk.message((res && res.ok ? '唤醒包已发送。\n' : '唤醒失败。\n') + ((res && res.output) || ''));
			}).catch((e) => vlk.message(vlk.rpcError(e)));
		}

		function addRow(dev) {
			dev = dev || { enabled: '1', name: '', mac: '', interface: 'br-lan', cron: '50 8 * * *' };
			const tr = E('tr');

			function cell(el) {
				const td = E('td');
				td.appendChild(el);
				tr.appendChild(td);
			}

			const en = vlk.select([['1', '是'], ['0', '否']], dev.enabled === '1' ? '1' : '0');
			en.name = 'enabled';
			cell(en);

			const name = vlk.input(dev.name || '', 'vlk-name', 'PC');
			name.name = 'name';
			cell(name);

			const mac = vlk.input(dev.mac || '', 'vlk-mac', 'B0:41:6F:0E:91:7B');
			mac.name = 'mac';
			cell(mac);

			const iface = vlk.input(dev.interface || 'br-lan', '', 'br-lan');
			iface.name = 'interface';
			cell(iface);

			const cron = vlk.input(dev.cron || '', 'vlk-cron', '50 8 * * *');
			cron.name = 'cron';
			cell(cron);

			cell(vlk.button('立即唤醒', '', () => wakeRow(tr)));
			cell(vlk.button('X', 'cbi-button-negative', () => {
				tbody.removeChild(tr);
				updateEmpty();
			}));

			tbody.appendChild(tr);
			updateEmpty();
		}

		function apply(res) {
			if (typeof res === 'number') {
				crontab.textContent = vlk.rpcStatus(res);
				return;
			}
			if (!res || !res.ok)
				return;
			while (tbody.firstChild)
				tbody.removeChild(tbody.firstChild);
			for (let d of (res.devices || []))
				addRow(d);
			updateEmpty();
			crontab.textContent = res.crontab ? res.crontab.trim() : '暂无生效的定时唤醒任务';
		}

		function save() {
			const devices = [];
			for (let i = 0; i < tbody.rows.length; i++) {
				const tr = tbody.rows[i];
				const name = tr.querySelector('[name="name"]').value.trim();
				const mac = tr.querySelector('[name="mac"]').value.trim();
				const rawIface = tr.querySelector('[name="interface"]').value.trim();
				const iface = rawIface || 'br-lan';
				const cron = tr.querySelector('[name="cron"]').value.trim();
				const en = tr.querySelector('[name="enabled"]').value;
				if (!name && !mac && !cron)
					continue;

				if (!/^([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}$/.test(mac)) {
					vlk.message('MAC 地址无效：' + mac);
					return;
				}
				if (!/^[A-Za-z0-9_.:-]+$/.test(iface)) {
					vlk.message('接口名无效：' + iface);
					return;
				}
				if (!/^[0-9*,/-]+(\s+[0-9*,/-]+){4}$/.test(cron)) {
					vlk.message('cron 表达式无效：' + cron);
					return;
				}
				devices.push({
					enabled: en,
					name: name,
					mac: mac.toUpperCase(),
					interface: iface,
					cron: cron
				});
			}

			callSet(devices).then((res) => {
				if (typeof res === 'number') {
					vlk.message(vlk.rpcStatus(res));
					return;
				}
				vlk.message((res && res.ok ? '已保存并生效。\n' : '保存失败。\n') + ((res && res.message) || ''));
				apply(res);
			}).catch((e) => vlk.message(vlk.rpcError(e)));
		}

		function wakeAll() {
			let log = '';
			let chain = Promise.resolve();
			for (let i = 0; i < tbody.rows.length; i++) {
				const tr = tbody.rows[i];
				chain = chain.then(() => {
					const mac = tr.querySelector('[name="mac"]').value.trim();
					const iface = tr.querySelector('[name="interface"]').value.trim() || 'br-lan';
					if (!/^([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}$/.test(mac)) {
						log += 'MAC 地址无效：' + mac + '\n';
						return;
					}
					return callWake(mac, iface).then((res) => {
						if (typeof res === 'number') {
							log += mac + '：' + vlk.rpcStatus(res) + '\n';
						} else {
							log += mac + '：' + (res && res.ok ? '已发送' : '失败') + '\n' + ((res && res.output) || '') + '\n';
						}
						vlk.message(log);
					}).catch((e) => {
						// 单台失败不影响后续设备继续唤醒
						log += mac + '：' + vlk.rpcError(e) + '\n';
						vlk.message(log);
					});
				});
			}
			chain.then(() => {
				if (!log)
					vlk.message('没有可唤醒的设备。');
			}).catch((e) => vlk.message(vlk.rpcError(e)));
		}

		root.appendChild(vlk.section('当前生效的定时唤醒', [
			crontab,
			E('p', { 'class': 'vlk-hint' }, '定时唤醒任务以 # >>> vlucky wol >>> 标记块写入 /etc/crontabs/root，与 DDNS 标记块及你的其他 cron 任务互不干扰。')
		]));

		root.appendChild(vlk.section('设备列表', [
			E('table', { 'class': 'vlk-table' }, [
				E('thead', {}, [E('tr', {}, [
					E('th', {}, '定时'), E('th', {}, '名称'),
					E('th', {}, 'MAC 地址'), E('th', {}, '发送接口'),
					E('th', {}, 'cron（分 时 日 月 周）'), E('th', {}, ''), E('th', {}, '')
				])]),
				tbody
			]),
			empty,
			E('p', { 'class': 'vlk-hint' }, 'cron 格式：分 时 日 月 周，例如 50 8 * * * 表示每天 08:50。关闭「定时」可只保留手动唤醒。'),
			E('div', { 'class': 'vlk-actions' }, [
				vlk.button('新增设备', '', () => addRow()),
				vlk.button('保存并生效', 'cbi-button-action', save),
				vlk.button('立即唤醒全部', '', wakeAll)
			]),
			out
		]));

		apply(data);
		return root;
	}
});
