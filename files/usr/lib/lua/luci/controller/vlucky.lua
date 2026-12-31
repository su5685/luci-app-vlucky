module("luci.controller.vlucky", package.seeall)

local fs   = require "nixio.fs"
local sys  = require "luci.sys"
local uci  = require "luci.model.uci".cursor()
local http = require "luci.http"

local SCHEDULE_SCRIPT = "/etc/init.d/vlucky"
local SYNC_SCRIPT     = "/usr/bin/vlucky-ddns"
local CONNLIMIT_SCRIPT = "/usr/bin/vlucky-connlimit"
local NFTRULE_FILE     = "/etc/nftables.d/connlimit-rule.nft"
local FORWARD_SCRIPT   = "/usr/bin/vlucky-forward"
local NFT_FORWARD_FILE = "/etc/nftables.d/vlucky-forward.nft"
local WOL_SCRIPT       = "/usr/bin/vlucky-wol"
local WOL_CRON_FILE    = "/etc/crontabs/vlucky-wol"

local function respond(tbl)
	http.prepare_content("application/json")
	http.write_json(tbl)
end

local function shquote(s)
	return "'" .. tostring(s):gsub("'", "'\\''") .. "'"
end

local function trim(s)
	return (tostring(s or ""):gsub("^%s+", ""):gsub("%s+$", ""))
end

local function valid_cron(expr)
	local parts = 0
	for word in tostring(expr or ""):gmatch("%S+") do
		parts = parts + 1
		if not word:match("^[0-9*,/-]+$") then
			return false
		end
	end
	return parts == 5
end

local function valid_ipv4(v)
	local a, b, c, d = tostring(v or ""):match("^(%d+)%.(%d+)%.(%d+)%.(%d+)$")
	if not a then
		return false
	end
	for _, part in ipairs({ a, b, c, d }) do
		local n = tonumber(part)
		if not n or n > 255 then
			return false
		end
	end
	return true
end

local function valid_port(v)
	local n = tonumber(v)
	return n and n >= 1 and n <= 65535 and math.floor(n) == n
end

local function valid_mac(v)
	return tostring(v or ""):match("^[0-9A-Fa-f][0-9A-Fa-f]:[0-9A-Fa-f][0-9A-Fa-f]:[0-9A-Fa-f][0-9A-Fa-f]:[0-9A-Fa-f][0-9A-Fa-f]:[0-9A-Fa-f][0-9A-Fa-f]:[0-9A-Fa-f][0-9A-Fa-f]$") ~= nil
end

local function valid_iface(v)
	local s = tostring(v or "")
	return s ~= "" and s:match("^[A-Za-z0-9_.:-]+$") ~= nil
end

local function valid_cidr(v)
	local ip, mask = tostring(v or ""):match("^(%d+%.%d+%.%d+%.%d+)/(%d+)$")
	if not ip then
		return false
	end
	local m = tonumber(mask)
	if not m or m < 0 or m > 32 then
		return false
	end
	for part in ip:gmatch("%d+") do
		local n = tonumber(part)
		if not n or n > 255 then
			return false
		end
	end
	return true
end

function index()
	entry({"admin", "services", "vlucky"}, firstchild(), _("Vlucky"), 90)
	entry({"admin", "services", "vlucky", "ddns"}, template("vlucky/main"),
		_("Aliyun IPv6 DDNS"), 10).leaf = true
	entry({"admin", "services", "vlucky", "connlimit"}, template("vlucky/connlimit"),
		_("UDP Connlimit"), 20).leaf = true
	entry({"admin", "services", "vlucky", "forward"}, template("vlucky/forward"),
		_("Port Forward"), 30).leaf = true
	entry({"admin", "services", "vlucky", "wol"}, template("vlucky/wol"),
		_("Wake on LAN"), 40).leaf = true
	entry({"admin", "services", "vlucky", "api", "config"},      call("api_config")).leaf = true
	entry({"admin", "services", "vlucky", "api", "records"},     call("api_records")).leaf = true
	entry({"admin", "services", "vlucky", "api", "sync"},        call("api_sync")).leaf = true
	entry({"admin", "services", "vlucky", "api", "interfaces"},  call("api_interfaces")).leaf = true
	entry({"admin", "services", "vlucky", "api", "connlimit"},   call("api_connlimit")).leaf = true
	entry({"admin", "services", "vlucky", "api", "forward"},     call("api_forward")).leaf = true
	entry({"admin", "services", "vlucky", "api", "wol"},         call("api_wol")).leaf = true
	entry({"admin", "services", "vlucky", "api", "wol_wake"},    call("api_wol_wake")).leaf = true
end

function api_config()
	if http.getenv("REQUEST_METHOD") == "POST" then
		local enabled = http.formvalue("enabled") == "1" and "1" or "0"
		local interval = tonumber(http.formvalue("interval")) or 10
		if interval < 1 or interval > 59 then
			interval = 10
		end
		local cron_expr = trim(http.formvalue("cron"))
		if not valid_cron(cron_expr) then
			cron_expr = ""
		end

		uci:set("vlucky", "general", "enabled", enabled)
		uci:set("vlucky", "general", "interval", tostring(interval))
		uci:set("vlucky", "general", "cron", cron_expr)
		uci:set("vlucky", "general", "access_key_id", trim(http.formvalue("access_key_id")))
		uci:set("vlucky", "general", "domain", trim(http.formvalue("domain")))

		local secret = http.formvalue("access_key_secret")
		if secret and secret ~= "" then
			uci:set("vlucky", "general", "access_key_secret", trim(secret))
		end
		if http.formvalue("clear_secret") == "1" then
			uci:set("vlucky", "general", "access_key_secret", "")
		end

		uci:commit("vlucky")
		sys.call(SCHEDULE_SCRIPT .. " restart >/dev/null 2>&1")
	end

	local g = uci:get_all("vlucky", "general") or {}
	respond({
		ok             = true,
		enabled        = g.enabled or "0",
		interval       = g.interval or "10",
		cron           = g.cron or "",
		access_key_id  = g.access_key_id or "",
		domain         = g.domain or "",
		has_secret     = (g.access_key_secret and g.access_key_secret ~= "")
	})
end

function api_records()
	if http.getenv("REQUEST_METHOD") == "POST" then
		local rrs    = http.formvalue("rr", true)
		local ifaces = http.formvalue("interface", true)
		local suffix = http.formvalue("suffix", true)
		local rids   = http.formvalue("record_id", true)
		local ens    = http.formvalue("enabled", true)
		local n = type(rrs) == "table" and #rrs or (rrs and 1 or 0)

		local olds = {}
		uci:foreach("vlucky", "record", function(s)
			olds[#olds + 1] = s[".name"]
		end)
		for _, sid in ipairs(olds) do
			uci:delete("vlucky", sid)
		end

		for i = 1, n do
			local rr    = trim(type(rrs)    == "table" and rrs[i]    or rrs)
			local iface = trim(type(ifaces) == "table" and ifaces[i] or ifaces)
			local suf   = trim(type(suffix) == "table" and suffix[i] or suffix)
			local rid   = trim(type(rids)   == "table" and rids[i]   or rids)
			local en    = type(ens) == "table" and ens[i] or ens
			if rr ~= "" and iface ~= "" and rid ~= "" then
				local sid = uci:add("vlucky", "record")
				uci:set("vlucky", sid, "rr", rr)
				uci:set("vlucky", sid, "interface", iface)
				uci:set("vlucky", sid, "suffix", suf)
				uci:set("vlucky", sid, "record_id", rid)
				uci:set("vlucky", sid, "enabled", en == "1" and "1" or "0")
			end
		end
		uci:commit("vlucky")
	end

	local records = {}
	uci:foreach("vlucky", "record", function(s)
		records[#records + 1] = {
			rr        = s.rr or "",
			interface = s.interface or "",
			suffix    = s.suffix or "",
			record_id = s.record_id or "",
			enabled   = s.enabled or "0"
		}
	end)
	respond({ ok = true, records = records })
end

function api_sync()
	math.randomseed(os.time())
	local prefix = fs.access("/bin/timeout") and "timeout 120 " or ""
	local tmp    = "/tmp/vlucky-sync-" .. tostring(math.random(10000000, 99999999))
	local cmd    = prefix .. shquote(SYNC_SCRIPT) .. " run >" .. shquote(tmp) .. " 2>&1"
	local rc     = os.execute(cmd)
	local out    = fs.readfile(tmp) or ""
	fs.remove(tmp)
	local code = type(rc) == "number" and rc or (rc and 0 or 1)
	respond({ ok = true, code = code, output = out })
end

function api_interfaces()
	local info, order = {}, {}
	local p = io.popen("ip -o link show 2>/dev/null")
	if p then
		for line in p:lines() do
			local name = line:match("^%d+:%s+([^:]+):")
			if name and name ~= "lo" then
				info[name] = {}
				order[#order + 1] = name
			end
		end
		p:close()
	end

	local p6 = io.popen("ip -6 -o addr show scope global 2>/dev/null")
	if p6 then
		for line in p6:lines() do
			local name, addr = line:match("^%d+:%s+([^:]+):%s+inet6%s+([^%s/]+)")
			if name and addr and info[name] then
				info[name][#info[name] + 1] = addr
			end
		end
		p6:close()
	end

	local list = {}
	for _, name in ipairs(order) do
		list[#list + 1] = { name = name, ipv6 = info[name] }
	end
	respond({ ok = true, interfaces = list })
end

function api_connlimit()
	if http.getenv("REQUEST_METHOD") == "POST" then
		local enabled = http.formvalue("enabled") == "1" and "1" or "0"
		local limit = tonumber(http.formvalue("limit")) or 80
		if limit < 1 or limit > 100000 then
			limit = 80
		end

		local raw = http.formvalue("subnet", true)
		local inputs = {}
		if type(raw) == "table" then
			inputs = raw
		elseif raw then
			inputs = { raw }
		end

		local clean, seen = {}, {}
		for _, s in ipairs(inputs) do
			s = trim(s)
			if valid_cidr(s) and not seen[s] then
				seen[s] = true
				clean[#clean + 1] = s
			end
		end

		if not uci:get("vlucky", "connlimit") then
			uci:add("vlucky", "connlimit", "connlimit")
		end
		uci:set("vlucky", "connlimit", "enabled", enabled)
		uci:set("vlucky", "connlimit", "limit", tostring(limit))
		uci:delete("vlucky", "connlimit", "subnet")
		for _, s in ipairs(clean) do
			uci:add("vlucky", "connlimit", "subnet", s)
		end
		uci:commit("vlucky")

		local rc = sys.call(CONNLIMIT_SCRIPT .. " apply >/tmp/vlucky-connlimit.log 2>&1")
		local msg = trim(fs.readfile("/tmp/vlucky-connlimit.log") or "")
		local ok = (type(rc) == "number" and rc == 0) or (rc == true)
		respond({ ok = ok, message = msg, enabled = enabled,
			limit = tostring(limit), subnets = clean })
		return
	end

	local c = uci:get_all("vlucky", "connlimit") or {}
	local subs = c.subnet
	if type(subs) == "string" then
		subs = { subs }
	end
	subs = subs or {}
	respond({
		ok      = true,
		enabled = c.enabled or "0",
		limit   = c.limit or "80",
		subnets = subs,
		active  = fs.access(NFTRULE_FILE) and true or false
	})
end

function api_forward()
	if http.getenv("REQUEST_METHOD") == "POST" then
		local ens    = http.formvalue("enabled", true)
		local ports  = http.formvalue("listen_port", true)
		local ips    = http.formvalue("target_ip", true)
		local tports = http.formvalue("target_port", true)
		local protos = http.formvalue("proto", true)
		local n = type(ports) == "table" and #ports or (ports and 1 or 0)

		local olds = {}
		uci:foreach("vlucky", "forward", function(s)
			olds[#olds + 1] = s[".name"]
		end)
		for _, sid in ipairs(olds) do
			uci:delete("vlucky", sid)
		end

		local seen, idx = {}, 0
		for i = 1, n do
			local lp = trim(type(ports)  == "table" and ports[i]  or ports)
			local ip = trim(type(ips)    == "table" and ips[i]    or ips)
			local tp = trim(type(tports) == "table" and tports[i] or tports)
			local pr = trim(type(protos) == "table" and protos[i] or protos)
			local en = type(ens) == "table" and ens[i] or ens
			pr = (pr == "udp") and "udp" or "tcp"

			if valid_port(lp) and valid_ipv4(ip) and valid_port(tp) then
				local key = pr .. ":" .. lp
				if not seen[key] then
					seen[key] = true
					idx = idx + 1
					local sid = uci:add("vlucky", "forward")
					uci:set("vlucky", sid, "enabled", en == "1" and "1" or "0")
					uci:set("vlucky", sid, "listen_port", lp)
					uci:set("vlucky", sid, "target_ip", ip)
					uci:set("vlucky", sid, "target_port", tp)
					uci:set("vlucky", sid, "proto", pr)
				end
			end
		end
		uci:commit("vlucky")

		local rc  = sys.call(FORWARD_SCRIPT .. " apply >/tmp/vlucky-forward.log 2>&1")
		local msg = trim(fs.readfile("/tmp/vlucky-forward.log") or "")
		local ok  = (type(rc) == "number" and rc == 0) or (rc == true)
		respond({ ok = ok, message = msg })
		return
	end

	local rules = {}
	uci:foreach("vlucky", "forward", function(s)
		rules[#rules + 1] = {
			enabled     = s.enabled or "0",
			listen_port = s.listen_port or "",
			target_ip   = s.target_ip or "",
			target_port = s.target_port or "",
			proto       = s.proto or "tcp"
		}
	end)
	respond({
		ok     = true,
		rules  = rules,
		active = fs.access(NFT_FORWARD_FILE) and true or false
	})
end

local function wol_list()
	local devices = {}
	uci:foreach("vlucky", "wol", function(s)
		devices[#devices + 1] = {
			enabled   = s.enabled or "0",
			name      = s.name or "",
			mac       = s.mac or "",
			interface = s.interface or "br-lan",
			cron      = s.cron or ""
		}
	end)
	return devices
end

function api_wol()
	if http.getenv("REQUEST_METHOD") == "POST" then
		local ens    = http.formvalue("enabled", true)
		local names  = http.formvalue("name", true)
		local macs   = http.formvalue("mac", true)
		local ifaces = http.formvalue("interface", true)
		local crons  = http.formvalue("cron", true)
		local n = type(macs) == "table" and #macs or (macs and 1 or 0)

		local parsed, err = {}, nil
		for i = 1, n do
			local mac   = trim(type(macs)   == "table" and macs[i]   or macs)
			local iface = trim(type(ifaces) == "table" and ifaces[i] or ifaces)
			local cron  = trim(type(crons)  == "table" and crons[i]  or crons)
			local name  = trim(type(names)  == "table" and names[i]  or names)
			local en    = type(ens) == "table" and ens[i] or ens

			if mac == "" and iface == "" and cron == "" and name == "" then
				-- ignore blank row
			elseif not valid_mac(mac) then
				err = "Invalid MAC address: " .. mac
				break
			elseif not valid_iface(iface) then
				err = "Invalid interface: " .. iface
				break
			elseif not valid_cron(cron) then
				err = "Invalid cron expression: " .. cron
				break
			else
				parsed[#parsed + 1] = {
					enabled = en == "1" and "1" or "0",
					name = name,
					mac = mac:upper(),
					interface = iface,
					cron = cron
				}
			end
		end
		if err then
			respond({ ok = false, message = err })
			return
		end

		local olds = {}
		uci:foreach("vlucky", "wol", function(s)
			olds[#olds + 1] = s[".name"]
		end)
		for _, sid in ipairs(olds) do
			uci:delete("vlucky", sid)
		end
		for _, d in ipairs(parsed) do
			local sid = uci:add("vlucky", "wol")
			uci:set("vlucky", sid, "enabled", d.enabled)
			uci:set("vlucky", sid, "name", d.name)
			uci:set("vlucky", sid, "mac", d.mac)
			uci:set("vlucky", sid, "interface", d.interface)
			uci:set("vlucky", sid, "cron", d.cron)
		end
		uci:commit("vlucky")

		local rc  = sys.call(WOL_SCRIPT .. " apply >/tmp/vlucky-wol.log 2>&1")
		local msg = trim(fs.readfile("/tmp/vlucky-wol.log") or "")
		local ok  = (type(rc) == "number" and rc == 0) or (rc == true)
		respond({ ok = ok, message = msg, devices = wol_list(),
			crontab = fs.readfile(WOL_CRON_FILE) or "" })
		return
	end

	respond({
		ok      = true,
		devices = wol_list(),
		crontab = fs.readfile(WOL_CRON_FILE) or ""
	})
end

function api_wol_wake()
	local mac   = trim(http.formvalue("mac"))
	local iface = trim(http.formvalue("interface"))
	if not valid_mac(mac) then
		respond({ ok = false, output = "Invalid MAC address: " .. mac })
		return
	end
	if iface == "" then
		iface = "br-lan"
	end
	if not valid_iface(iface) then
		respond({ ok = false, output = "Invalid interface: " .. iface })
		return
	end

	math.randomseed(os.time())
	local prefix = fs.access("/bin/timeout") and "timeout 15 " or ""
	local tmp    = "/tmp/vlucky-wol-" .. tostring(math.random(10000000, 99999999))
	local cmd    = prefix .. shquote(WOL_SCRIPT) .. " wake " .. shquote(mac) .. " " .. shquote(iface) ..
		" >" .. shquote(tmp) .. " 2>&1"
	local rc     = os.execute(cmd)
	local out    = fs.readfile(tmp) or ""
	fs.remove(tmp)
	local code = type(rc) == "number" and rc or (rc and 0 or 1)
	respond({ ok = code == 0, code = code, output = out })
end
