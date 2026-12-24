import { getRoleMenuSections } from '../config/menuConfig.js';

// The permissions the sidebar checks for a page, limited to ids the backend knows.
const pagePermissions = (item, known) => {
  const ids = item.permission
    ? [item.permission]
    : (item.permissions || item.modulePermissions || []);
  return ids.filter((id) => known.has(id));
};

/**
 * Sidebar menu -> permission sections, in sidebar order.
 * Returns [{ key, title, icon, pages: [{ key, title, group, depth, permissions, grant, roles }] }]
 *
 * `permissions` are every id that makes the sidebar show the page (any one is enough);
 * `grant` is the page's main permission, the one ticked when the page is selected.
 */
export const buildSidebarPermissionSections = (known, role) => {
  // Same role rules as the sidebar: a page (or its parent group) can be limited to
  // some roles or hidden from others. Without a role every page is listed.
  const visibleForRole = (item) => {
    if (!role) return true;
    if (item.roles?.length && !item.roles.includes(role)) return false;
    if (item.excludeRoles?.length && item.excludeRoles.includes(role)) return false;
    return true;
  };

  const flatten = (items, depth, trail) => items.flatMap((item) => {
    if (!visibleForRole(item)) return [];
    if (item.hasSubmenu && item.items?.length) {
      return flatten(item.items, depth + 1, [...trail, (role && item.roleTitles?.[role]) || item.title]);
    }
    const permissions = pagePermissions(item, known);
    if (!permissions.length) return [];
    return [{
      key: item.id || item.path || item.title,
      title: item.title,
      group: trail.length ? trail.join(' › ') : '',
      depth,
      permissions,
      // When a page accepts any of several permissions, ticking it grants only the
      // first (the page's main one) so it never hands out e.g. an approve right.
      // A role can name a narrower grant (e.g. Finance & Accounts gets add-only Product
      // Master and read-only Customer/Vehicle Master) so ticking the page never hands
      // it the full permission.
      grant: (role && item.roleGrants?.[role] && permissions.includes(item.roleGrants[role]))
        ? item.roleGrants[role]
        : permissions[0],
      roles: item.roles,
    }];
  });

  return getRoleMenuSections()
    .filter(Boolean)
    .filter(visibleForRole)
    .map((section) => {
      const pages = section.hasSubmenu && section.items?.length
        ? flatten(section.items, 0, [])
        : flatten([section], 0, []);
      return { key: section.id, title: section.title, icon: section.icon, pages };
    })
    .filter((section) => section.pages.length > 0);
};
