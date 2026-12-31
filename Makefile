include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-vlucky
PKG_VERSION:=1.0.0
PKG_RELEASE:=2
PKG_MAINTAINER:=Vlucky

include $(INCLUDE_DIR)/package.mk

define Package/luci-app-vlucky
	SECTION:=luci
	CATEGORY:=LuCI
	SUBMENU:=3. Applications
	TITLE:=Vlucky - Aliyun IPv6 DDNS
	DEPENDS:=+luci-base +luci-mod-admin-full +cron +curl +ca-certificates +openssl-util +iproute2
	PKGARCH:=all
endef

define Package/luci-app-vlucky/description
	LuCI frontend for Aliyun IPv6 DDNS with scheduled update and manual sync.
endef

define Build/Compile
endef

define Package/luci-app-vlucky/install
	$(INSTALL_DIR) $(1)/etc/config
	$(CP) ./files/etc/config/vlucky $(1)/etc/config/vlucky

	$(INSTALL_DIR) $(1)/etc/init.d
	$(INSTALL_BIN) ./files/etc/init.d/vlucky $(1)/etc/init.d/vlucky

	$(INSTALL_DIR) $(1)/usr/bin
	$(INSTALL_BIN) ./files/usr/bin/vlucky-ddns $(1)/usr/bin/vlucky-ddns

	$(INSTALL_DIR) $(1)/usr/lib/lua/luci/controller
	$(CP) ./files/usr/lib/lua/luci/controller/vlucky.lua $(1)/usr/lib/lua/luci/controller/vlucky.lua

	$(INSTALL_DIR) $(1)/usr/lib/lua/luci/view/vlucky
	$(CP) ./files/usr/lib/lua/luci/view/vlucky/main.htm $(1)/usr/lib/lua/luci/view/vlucky/main.htm
endef

$(eval $(call BuildPackage,luci-app-vlucky))
