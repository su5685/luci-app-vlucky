include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-vlucky
PKG_VERSION:=1.0.0
PKG_RELEASE:=5
PKG_MAINTAINER:=Vlucky

include $(INCLUDE_DIR)/package.mk

define Package/luci-app-vlucky
	SECTION:=luci
	CATEGORY:=LuCI
	SUBMENU:=3. Applications
	TITLE:=Vlucky - Aliyun IPv6 DDNS, Connlimit, Port Forward & Wake on LAN
	DEPENDS:=+luci-base +luci-compat +luci-mod-admin-full +cron +curl +ca-certificates +openssl-util +iproute2 +firewall4 +kmod-nft-connlimit +socat +etherwake
	PKGARCH:=all
endef

define Package/luci-app-vlucky/description
	LuCI frontend for Aliyun IPv6 DDNS, fw4 UDP connection limit, socat IPv6 port forward and Wake on LAN.
endef

define Build/Compile
endef

define Package/luci-app-vlucky/install
	$(INSTALL_DIR) $(1)/etc/config
	$(CP) ./files/etc/config/vlucky $(1)/etc/config/vlucky

	$(INSTALL_DIR) $(1)/etc/init.d
	$(INSTALL_BIN) ./files/etc/init.d/vlucky $(1)/etc/init.d/vlucky
	$(INSTALL_BIN) ./files/etc/init.d/vlucky-forward $(1)/etc/init.d/vlucky-forward

	$(INSTALL_DIR) $(1)/usr/bin
	$(INSTALL_BIN) ./files/usr/bin/vlucky-ddns $(1)/usr/bin/vlucky-ddns
	$(INSTALL_BIN) ./files/usr/bin/vlucky-connlimit $(1)/usr/bin/vlucky-connlimit
	$(INSTALL_BIN) ./files/usr/bin/vlucky-forward $(1)/usr/bin/vlucky-forward
	$(INSTALL_BIN) ./files/usr/bin/vlucky-wol $(1)/usr/bin/vlucky-wol

	$(INSTALL_DIR) $(1)/usr/lib/lua/luci/controller
	$(CP) ./files/usr/lib/lua/luci/controller/vlucky.lua $(1)/usr/lib/lua/luci/controller/vlucky.lua

	$(INSTALL_DIR) $(1)/usr/lib/lua/luci/view/vlucky
	$(CP) ./files/usr/lib/lua/luci/view/vlucky/main.htm $(1)/usr/lib/lua/luci/view/vlucky/main.htm
	$(CP) ./files/usr/lib/lua/luci/view/vlucky/connlimit.htm $(1)/usr/lib/lua/luci/view/vlucky/connlimit.htm
	$(CP) ./files/usr/lib/lua/luci/view/vlucky/forward.htm $(1)/usr/lib/lua/luci/view/vlucky/forward.htm
	$(CP) ./files/usr/lib/lua/luci/view/vlucky/wol.htm $(1)/usr/lib/lua/luci/view/vlucky/wol.htm
endef

define Package/luci-app-vlucky/postinst
#!/bin/sh
/etc/init.d/vlucky-forward enable >/dev/null 2>&1
/usr/bin/vlucky-wol apply >/dev/null 2>&1
exit 0
endef

$(eval $(call BuildPackage,luci-app-vlucky))
