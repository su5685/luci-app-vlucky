include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-vlucky
PKG_VERSION:=1.0.0
PKG_RELEASE:=32
PKG_MAINTAINER:=Vlucky

include $(INCLUDE_DIR)/package.mk

define Package/luci-app-vlucky
	SECTION:=luci
	CATEGORY:=LuCI
	SUBMENU:=3. Applications
	TITLE:=Vlucky - Aliyun IPv6 DDNS, Connlimit, Port Forward & Wake on LAN (all modules)
	DEPENDS:=+luci-base +curl +openssl-util +ip +firewall4 +kmod-nft-connlimit +socat +etherwake
	PKGARCH:=all
endef

define Package/luci-app-vlucky/description
	All four Vlucky modules in one package. OpenWrt 25.12+ native JS/ucode LuCI app, no Lua or luci-compat required.
endef

define Package/luci-app-vlucky/postinst
#!/bin/sh
/etc/init.d/rpcd restart >/dev/null 2>&1
/etc/init.d/vlucky enable >/dev/null 2>&1
/etc/init.d/vlucky restart >/dev/null 2>&1
/etc/init.d/vlucky-forward enable >/dev/null 2>&1
/etc/init.d/vlucky-forward restart >/dev/null 2>&1
uci -q show vlucky 2>/dev/null | grep -q "=forward$$" && /usr/bin/vlucky-forward apply >/dev/null 2>&1
[ -n "$$(uci -q get vlucky.connlimit.subnet)" ] && /usr/bin/vlucky-connlimit set "$$(uci -q get vlucky.connlimit.limit)" "$$(uci -q get vlucky.connlimit.subnet)" >/dev/null 2>&1
/usr/bin/vlucky-wol apply >/dev/null 2>&1
exit 0
endef

define Package/luci-app-vlucky/prerm
#!/bin/sh
/usr/bin/vlucky-cleanup all >/dev/null 2>&1
exit 0
endef

define Package/luci-app-vlucky/postrm
#!/bin/sh
/etc/init.d/rpcd restart >/dev/null 2>&1
rm -f /tmp/luci-indexcache* /tmp/luci-modulecache/* 2>/dev/null
exit 0
endef

define Package/luci-app-vlucky-base
	SECTION:=luci
	CATEGORY:=LuCI
	SUBMENU:=3. Applications
	TITLE:=Vlucky - Common UCI config, menu and ucode RPC backend
	DEPENDS:=+luci-base
	PKGARCH:=all
endef

define Package/luci-app-vlucky-base/description
	Common configuration, LuCI menu, rpcd ACL and ucode backend for Vlucky modules.
endef

define Package/luci-app-vlucky-base/postinst
#!/bin/sh
/etc/init.d/rpcd restart >/dev/null 2>&1
exit 0
endef

define Package/luci-app-vlucky-base/prerm
#!/bin/sh
/usr/bin/vlucky-cleanup all >/dev/null 2>&1
exit 0
endef

define Package/luci-app-vlucky-base/postrm
#!/bin/sh
/etc/init.d/rpcd restart >/dev/null 2>&1
rm -f /tmp/luci-indexcache* /tmp/luci-modulecache/* 2>/dev/null
exit 0
endef

define Package/luci-app-vlucky-ddns
	SECTION:=luci
	CATEGORY:=LuCI
	SUBMENU:=3. Applications
	TITLE:=Vlucky - Aliyun IPv6 DDNS
	DEPENDS:=+luci-app-vlucky-base +curl +openssl-util +ip
	PKGARCH:=all
endef

define Package/luci-app-vlucky-ddns/description
	Aliyun DNS AAAA record updater with UCI config, cron schedule and manual sync.
endef

define Package/luci-app-vlucky-ddns/postinst
#!/bin/sh
/etc/init.d/vlucky enable >/dev/null 2>&1
/etc/init.d/vlucky restart >/dev/null 2>&1
exit 0
endef

define Package/luci-app-vlucky-ddns/prerm
#!/bin/sh
[ -x /usr/bin/vlucky-cleanup ] && /usr/bin/vlucky-cleanup ddns >/dev/null 2>&1
exit 0
endef

define Package/luci-app-vlucky-ddns/postrm
#!/bin/sh
rm -f /tmp/luci-indexcache* /tmp/luci-modulecache/* 2>/dev/null
exit 0
endef

define Package/luci-app-vlucky-connlimit
	SECTION:=luci
	CATEGORY:=LuCI
	SUBMENU:=3. Applications
	TITLE:=Vlucky - UDP Connlimit (fw4)
	DEPENDS:=+luci-app-vlucky-base +firewall4 +kmod-nft-connlimit
	PKGARCH:=all
endef

define Package/luci-app-vlucky-connlimit/description
	Per-source-IP UDP connection limit for firewall4 / nftables.
endef

define Package/luci-app-vlucky-connlimit/prerm
#!/bin/sh
[ -x /usr/bin/vlucky-cleanup ] && /usr/bin/vlucky-cleanup connlimit >/dev/null 2>&1
exit 0
endef

define Package/luci-app-vlucky-connlimit/postrm
#!/bin/sh
rm -f /tmp/luci-indexcache* /tmp/luci-modulecache/* 2>/dev/null
exit 0
endef

define Package/luci-app-vlucky-forward
	SECTION:=luci
	CATEGORY:=LuCI
	SUBMENU:=3. Applications
	TITLE:=Vlucky - IPv6 Port Forward (socat)
	DEPENDS:=+luci-app-vlucky-base +socat +firewall4
	PKGARCH:=all
endef

define Package/luci-app-vlucky-forward/description
	Forward router IPv6 ports to internal IPv4 hosts using socat with automatic fw4 rules.
endef

define Package/luci-app-vlucky-wol
	SECTION:=luci
	CATEGORY:=LuCI
	SUBMENU:=3. Applications
	TITLE:=Vlucky - Wake on LAN (etherwake)
	DEPENDS:=+luci-app-vlucky-base +etherwake
	PKGARCH:=all
endef

define Package/luci-app-vlucky-wol/description
	Scheduled and on-demand Wake on LAN via etherwake.
endef

define Build/Compile
endef

define Package/luci-app-vlucky/install
	$(INSTALL_DIR) $(1)/etc/config
	$(CP) ./files/etc/config/vlucky $(1)/etc/config/vlucky

	$(INSTALL_DIR) $(1)/lib/upgrade/keep.d
	$(CP) ./files/lib/upgrade/keep.d/vlucky $(1)/lib/upgrade/keep.d/vlucky

	$(INSTALL_DIR) $(1)/etc/init.d
	$(INSTALL_BIN) ./files/etc/init.d/vlucky $(1)/etc/init.d/vlucky
	$(INSTALL_BIN) ./files/etc/init.d/vlucky-forward $(1)/etc/init.d/vlucky-forward

	$(INSTALL_DIR) $(1)/usr/bin
	$(INSTALL_BIN) ./files/usr/bin/vlucky-cleanup $(1)/usr/bin/vlucky-cleanup
	$(INSTALL_BIN) ./files/usr/bin/vlucky-ddns $(1)/usr/bin/vlucky-ddns
	$(INSTALL_BIN) ./files/usr/bin/vlucky-connlimit $(1)/usr/bin/vlucky-connlimit
	$(INSTALL_BIN) ./files/usr/bin/vlucky-forward $(1)/usr/bin/vlucky-forward
	$(INSTALL_BIN) ./files/usr/bin/vlucky-wol $(1)/usr/bin/vlucky-wol

	$(INSTALL_DIR) $(1)/usr/share/luci/menu.d
	$(CP) ./files/usr/share/luci/menu.d/luci-app-vlucky.json $(1)/usr/share/luci/menu.d/

	$(INSTALL_DIR) $(1)/usr/share/rpcd/acl.d
	$(CP) ./files/usr/share/rpcd/acl.d/luci-app-vlucky.json $(1)/usr/share/rpcd/acl.d/

	$(INSTALL_DIR) $(1)/usr/share/rpcd/ucode
	$(CP) ./files/usr/share/rpcd/ucode/vlucky $(1)/usr/share/rpcd/ucode/vlucky

	$(INSTALL_DIR) $(1)/www/luci-static/resources/view/vlucky
	$(CP) ./files/www/luci-static/resources/view/vlucky/*.js $(1)/www/luci-static/resources/view/vlucky/
endef

define Package/luci-app-vlucky-base/install
	$(INSTALL_DIR) $(1)/etc/config
	$(CP) ./files/etc/config/vlucky $(1)/etc/config/vlucky

	$(INSTALL_DIR) $(1)/usr/bin
	$(INSTALL_BIN) ./files/usr/bin/vlucky-cleanup $(1)/usr/bin/vlucky-cleanup

	$(INSTALL_DIR) $(1)/lib/upgrade/keep.d
	$(CP) ./files/lib/upgrade/keep.d/vlucky $(1)/lib/upgrade/keep.d/vlucky

	$(INSTALL_DIR) $(1)/usr/share/luci/menu.d
	$(CP) ./files/usr/share/luci/menu.d/luci-app-vlucky.json $(1)/usr/share/luci/menu.d/

	$(INSTALL_DIR) $(1)/usr/share/rpcd/acl.d
	$(CP) ./files/usr/share/rpcd/acl.d/luci-app-vlucky.json $(1)/usr/share/rpcd/acl.d/

	$(INSTALL_DIR) $(1)/usr/share/rpcd/ucode
	$(CP) ./files/usr/share/rpcd/ucode/vlucky $(1)/usr/share/rpcd/ucode/vlucky

	$(INSTALL_DIR) $(1)/www/luci-static/resources/view/vlucky
	$(CP) ./files/www/luci-static/resources/view/vlucky/common.js $(1)/www/luci-static/resources/view/vlucky/
	$(CP) ./files/www/luci-static/resources/view/vlucky/backup.js $(1)/www/luci-static/resources/view/vlucky/
endef

define Package/luci-app-vlucky-ddns/install
	$(INSTALL_DIR) $(1)/etc/init.d
	$(INSTALL_BIN) ./files/etc/init.d/vlucky $(1)/etc/init.d/vlucky

	$(INSTALL_DIR) $(1)/usr/bin
	$(INSTALL_BIN) ./files/usr/bin/vlucky-ddns $(1)/usr/bin/vlucky-ddns

	$(INSTALL_DIR) $(1)/www/luci-static/resources/view/vlucky
	$(CP) ./files/www/luci-static/resources/view/vlucky/ddns.js $(1)/www/luci-static/resources/view/vlucky/
endef

define Package/luci-app-vlucky-connlimit/install
	$(INSTALL_DIR) $(1)/usr/bin
	$(INSTALL_BIN) ./files/usr/bin/vlucky-connlimit $(1)/usr/bin/vlucky-connlimit

	$(INSTALL_DIR) $(1)/www/luci-static/resources/view/vlucky
	$(CP) ./files/www/luci-static/resources/view/vlucky/connlimit.js $(1)/www/luci-static/resources/view/vlucky/
endef

define Package/luci-app-vlucky-forward/install
	$(INSTALL_DIR) $(1)/etc/init.d
	$(INSTALL_BIN) ./files/etc/init.d/vlucky-forward $(1)/etc/init.d/vlucky-forward

	$(INSTALL_DIR) $(1)/usr/bin
	$(INSTALL_BIN) ./files/usr/bin/vlucky-forward $(1)/usr/bin/vlucky-forward

	$(INSTALL_DIR) $(1)/www/luci-static/resources/view/vlucky
	$(CP) ./files/www/luci-static/resources/view/vlucky/forward.js $(1)/www/luci-static/resources/view/vlucky/
endef

define Package/luci-app-vlucky-forward/postinst
#!/bin/sh
/etc/init.d/vlucky-forward enable >/dev/null 2>&1
/etc/init.d/vlucky-forward restart >/dev/null 2>&1
exit 0
endef

define Package/luci-app-vlucky-forward/prerm
#!/bin/sh
[ -x /usr/bin/vlucky-cleanup ] && /usr/bin/vlucky-cleanup forward >/dev/null 2>&1
exit 0
endef

define Package/luci-app-vlucky-forward/postrm
#!/bin/sh
rm -f /tmp/luci-indexcache* /tmp/luci-modulecache/* 2>/dev/null
exit 0
endef

define Package/luci-app-vlucky-wol/install
	$(INSTALL_DIR) $(1)/usr/bin
	$(INSTALL_BIN) ./files/usr/bin/vlucky-wol $(1)/usr/bin/vlucky-wol

	$(INSTALL_DIR) $(1)/www/luci-static/resources/view/vlucky
	$(CP) ./files/www/luci-static/resources/view/vlucky/wol.js $(1)/www/luci-static/resources/view/vlucky/
endef

define Package/luci-app-vlucky-wol/postinst
#!/bin/sh
/usr/bin/vlucky-wol apply >/dev/null 2>&1
exit 0
endef

define Package/luci-app-vlucky-wol/prerm
#!/bin/sh
[ -x /usr/bin/vlucky-cleanup ] && /usr/bin/vlucky-cleanup wol >/dev/null 2>&1
exit 0
endef

define Package/luci-app-vlucky-wol/postrm
#!/bin/sh
rm -f /tmp/luci-indexcache* /tmp/luci-modulecache/* 2>/dev/null
exit 0
endef

$(eval $(call BuildPackage,luci-app-vlucky))
$(eval $(call BuildPackage,luci-app-vlucky-base))
$(eval $(call BuildPackage,luci-app-vlucky-ddns))
$(eval $(call BuildPackage,luci-app-vlucky-connlimit))
$(eval $(call BuildPackage,luci-app-vlucky-forward))
$(eval $(call BuildPackage,luci-app-vlucky-wol))
