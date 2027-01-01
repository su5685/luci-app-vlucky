'use strict';
'require view';
'require rpc';
'require view.vlucky.common as vlk';

const callExport = rpc.declare({ object: 'vlucky', method: 'export_config', reject: true });
const callImport = rpc.declare({ object: 'vlucky', method: 'import_config', params: ['data'], reject: true });

function pad(n) {
	return n < 10 ? '0' + n : '' + n;
}

function stamp() {
	const d = new Date();
	return d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' +
		pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds());
}

return view.extend({
	load() {
		return null;
	},

	render() {
		const root = vlk.header('Vlucky - 配置备份与恢复');
		const out = E('pre', { 'class': 'vlk-output', 'id': 'vlk-output' });
		const exportBox = E('textarea', {
			'class': 'vlk-json',
			'rows': '14',
			'readonly': 'readonly',
			'placeholder': '点击「生成备份」后在此显示备份 JSON，也可点「下载备份文件」保存为 .json 文件。'
		});
		const importBox = E('textarea', {
			'class': 'vlk-json',
			'rows': '14',
			'placeholder': '在此粘贴备份 JSON，或点击「选择备份文件」载入本地 .json 文件。'
		});
		const fileInput = E('input', { 'type': 'file', 'accept': '.json,application/json', 'style': 'display:none' });
		let currentJson = '';

		function setOut(text) {
			out.textContent = text;
		}

		/* ---- 导出 ---- */
		function generate() {
			setOut('正在读取配置...');
			callExport().then((res) => {
				if (typeof res === 'number') {
					setOut(vlk.rpcStatus(res));
					return;
				}
				if (!res || !res.ok || !res.backup) {
					setOut('生成备份失败。' + ((res && res.message) ? '\n' + res.message : ''));
					return;
				}
				const b = res.backup;
				const doc = {
					format: b.format || 'vlucky-backup',
					version: b.version || 1,
					exported_at: new Date().toString(),
					general: b.general || {},
					records: b.records || [],
					connlimit: b.connlimit || { limit: '80', subnets: [] },
					forward: b.forward || [],
					wol: b.wol || []
				};
				currentJson = JSON.stringify(doc, null, 2);
				exportBox.value = currentJson;
				setOut('备份已生成：DNS 记录 ' + doc.records.length + ' 条，端口转发 ' + doc.forward.length +
					' 条，唤醒设备 ' + doc.wol.length + ' 台，连接数限制 ' + ((doc.connlimit.subnets || []).length) +
					' 个网段。文件包含 AccessKey Secret 明文，请妥善保管。');
			}).catch((e) => setOut(vlk.rpcError(e)));
		}

		function download() {
			if (!currentJson) {
				setOut('请先点击「生成备份」。');
				return;
			}
			const name = 'vlucky-backup-' + stamp() + '.json';
			const blob = new Blob([currentJson + '\n'], { type: 'application/json' });
			const url = URL.createObjectURL(blob);
			const a = E('a', { 'href': url, 'download': name });
			document.body.appendChild(a);
			a.click();
			document.body.removeChild(a);
			setTimeout(() => URL.revokeObjectURL(url), 1000);
			setOut('已开始下载 ' + name);
		}

		const exportSec = vlk.section('导出配置', [
			E('p', { 'class': 'vlk-hint' }, '导出全部模块配置为 JSON：DDNS 凭据与解析记录、UDP 连接数限制、端口转发规则、网络唤醒设备与定时。备份文件含 AccessKey Secret 明文，请勿随意外传。'),
			exportBox,
			E('div', { 'class': 'vlk-actions' }, [
				vlk.button('生成备份', '', generate),
				vlk.button('下载备份文件', 'cbi-button-positive', download)
			])
		]);

		/* ---- 导入 ---- */
		fileInput.onchange = () => {
			const f = fileInput.files && fileInput.files[0];
			if (!f)
				return;
			const reader = new FileReader();
			reader.onload = () => {
				importBox.value = '' + (reader.result || '');
				setOut('已载入文件：' + f.name + '（' + importBox.value.length + ' 字节），确认无误后点击「导入并生效」。');
				fileInput.value = '';
			};
			reader.onerror = () => setOut('读取文件失败。');
			reader.readAsText(f);
		};

		function doImport() {
			const text = importBox.value.trim();
			if (!text) {
				setOut('请先粘贴备份内容或选择备份文件。');
				return;
			}
			if (!window.confirm('导入将先清空当前所有 Vlucky 配置（DDNS、连接数限制、端口转发、网络唤醒），再按备份内容整体覆盖并立即生效，且不可撤销。\n\n确定继续？'))
				return;

			setOut('正在导入并应用...');
			callImport(text).then((res) => {
				if (typeof res === 'number') {
					setOut(vlk.rpcStatus(res));
					return;
				}
				const ok = res && res.ok;
				setOut((ok ? '导入成功。\n' : '导入未完全成功。\n') + ((res && res.message) || ''));
				if (ok)
					exportBox.value = '';
				currentJson = '';
			}).catch((e) => setOut(vlk.rpcError(e)));
		}

		const importSec = vlk.section('导入配置', [
			E('p', { 'class': 'vlk-hint' }, '导入时会先清空当前所有 Vlucky 配置，再写入备份内容，并自动重新生成 DDNS/WOL 定时任务、端口转发防火墙规则与 socat 进程、连接数限制规则。导入前建议先「生成备份」留底。'),
			importBox,
			fileInput,
			E('div', { 'class': 'vlk-actions' }, [
				vlk.button('选择备份文件', '', () => fileInput.click()),
				vlk.button('导入并生效', 'cbi-button-negative', doImport)
			]),
			out
		]);

		root.appendChild(exportSec);
		root.appendChild(importSec);
		return root;
	}
});
