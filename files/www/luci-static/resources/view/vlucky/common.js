'use strict';
'require baseclass';

const CSS = `
.vlk-row { display: flex; gap: 10px; align-items: center; margin: 8px 0; flex-wrap: wrap; }
.vlk-row > label { min-width: 150px; }
.vlk-table { width: 100%; border-collapse: collapse; margin: 8px 0; }
.vlk-table th, .vlk-table td { padding: 6px; text-align: left; border-bottom: 1px solid var(--border-color, #ccc); vertical-align: top; }
.vlk-table input, .vlk-table select { width: 100%; box-sizing: border-box; min-width: 70px; }
.vlk-table .vlk-iface { min-width: 130px; }
.vlk-table .vlk-suffix { min-width: 80px; }
.vlk-table .vlk-rid { min-width: 170px; }
.vlk-table .vlk-port { min-width: 90px; }
.vlk-table .vlk-ip { min-width: 140px; }
.vlk-table .vlk-mac { min-width: 150px; }
.vlk-table .vlk-cron { min-width: 120px; }
.vlk-table .vlk-name { min-width: 90px; }
.vlk-ipv6 { font-family: var(--font-mono, monospace); font-size: 11px; white-space: pre-line; word-break: break-all; opacity: .85; }
.vlk-ridbox { display: flex; gap: 4px; align-items: center; }
.vlk-ridbox input { width: auto; flex: 1 1 auto; min-width: 90px; }
.vlk-mini { padding: 2px 6px; font-size: 12px; white-space: nowrap; }
.vlk-actions { display: flex; gap: 8px; align-items: center; margin: 12px 0; flex-wrap: wrap; }
.vlk-output { min-height: 70px; max-height: 320px; overflow: auto; background: var(--background, #fff); color: var(--foreground, #222); border: 1px solid var(--border-color, #ccc); border-radius: 4px; padding: 8px; font-family: var(--font-mono, monospace); font-size: 12px; white-space: pre-wrap; }
.vlk-hint { font-size: 12px; opacity: .7; margin: 6px 0 0; }
.vlk-json { width: 100%; box-sizing: border-box; min-height: 200px; background: var(--background, #fff); color: var(--foreground, #222); border: 1px solid var(--border-color, #ccc); border-radius: 4px; padding: 8px; font-family: var(--font-mono, monospace); font-size: 12px; }
`;

return baseclass.extend({
	header(title) {
		let style = document.getElementById('vlk-css');
		if (!style) {
			style = E('style', { 'id': 'vlk-css' });
			document.head.appendChild(style);
		}
		style.textContent = CSS;

		return E('div', { 'class': 'cbi-map' }, [
			E('h2', { 'name': 'content' }, title)
		]);
	},

	section(title, children) {
		return E('div', { 'class': 'cbi-section' }, [
			E('h3', {}, title),
			E('div', { 'class': 'cbi-section-node' }, children)
		]);
	},

	button(text, cls, onclick) {
		const btn = E('button', {
			'type': 'button',
			'class': 'btn ' + (cls || '')
		}, text);
		btn.onclick = onclick;
		return btn;
	},

	select(options, value) {
		const sel = E('select');
		for (let opt of options) {
			const o = E('option', { 'value': opt[0] }, opt[1]);
			sel.appendChild(o);
		}
		sel.value = value;
		return sel;
	},

	input(value, cls, placeholder) {
		return E('input', {
			'type': 'text',
			'class': cls || '',
			'placeholder': placeholder || '',
			'value': value == null ? '' : value
		});
	},

	message(text) {
		const el = document.getElementById('vlk-output');
		if (el)
			el.textContent = text;
	},

	/* 把 rpc 返回的 ubus 状态码（未开启 reject 时数字会被当作结果）转成可读提示 */
	rpcStatus(code) {
		if (typeof code !== 'number')
			return '';
		if (code === 3)
			return '后端接口尚未加载（ubus code 3 / 方法未找到）：请在 SSH 执行 /etc/init.d/rpcd restart 后刷新页面重试。';
		if (code === 6)
			return '权限不足（ubus code 6 / 访问被拒绝）：请确认使用管理员账号登录并刷新页面重试。';
		return '后端调用失败（ubus code ' + code + '）：请刷新页面，或 SSH 执行 /etc/init.d/rpcd restart 后重试。';
	},

	/* 把 rejected 的 rpc 异常转成可读提示（对象未加载/方法未找到时给出修复命令） */
	rpcError(e) {
		const msg = (e && e.message) ? e.message : String(e);
		if (/ubus code 3\b/.test(msg) || /方法未找到|Method not found|对象未找到|Object not found/i.test(msg))
			return '后端接口尚未加载（rpcd 运行的是旧版脚本）：请在 SSH 执行 /etc/init.d/rpcd restart 后刷新页面重试。\n原始错误：' + msg;
		if (/ubus code 6\b/.test(msg) || /Permission denied|访问被拒绝/i.test(msg))
			return '权限不足：请确认使用管理员账号登录并刷新页面重试。\n原始错误：' + msg;
		return '请求错误：' + msg;
	}
});
