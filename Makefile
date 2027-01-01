include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-vlucky
PKG_VERSION:=1.0.0
PKG_RELEASE:=34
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

$(eval $(call BuildPackage,luci-app-vlucky))
