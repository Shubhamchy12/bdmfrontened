import { useMemo, useState } from 'react';
import { Button, Checkbox, Collapse, Input, Space, Tag, Tooltip } from 'antd';
import { SearchOutlined } from '@ant-design/icons';
import { buildSidebarPermissionSections } from '../../utils/sidebarPermissions.js';

/**
 * Custom-permission picker laid out exactly like the sidebar.
 *
 * Every sidebar page is shown under its sidebar section, in sidebar order. Ticking a
 * page grants the permission the sidebar checks for that page, so what is ticked here
 * is what the user will see in the sidebar. Permissions that do not open a page of
 * their own (create / approve / delete and similar actions) are listed afterwards
 * under "Actions & other permissions", grouped by their backend category.
 *
 * value / onChange: array of permission ids (plugs straight into antd Form.Item).
 */

const SidebarPermissionPicker = ({ value = [], onChange, permissionsConfig = {} }) => {
  const [query, setQuery] = useState('');

  const names = useMemo(() => {
    const map = new Map();
    Object.values(permissionsConfig).forEach((list) => (list || []).forEach((p) => map.set(p.id, p.name)));
    return map;
  }, [permissionsConfig]);

  const known = useMemo(() => new Set([...names.keys()].filter((id) => id !== '*')), [names]);
  const sections = useMemo(() => buildSidebarPermissionSections(known), [known]);

  // Permissions not reachable from any sidebar page, grouped by backend category.
  const otherGroups = useMemo(() => {
    // Only a page's main permission counts as "on the sidebar"; the extra ones a page
    // also accepts (e.g. po.approve) stay selectable below so they can still be granted.
    const onSidebar = new Set(sections.flatMap((s) => s.pages.map((p) => p.grant)));
    return Object.entries(permissionsConfig)
      .map(([category, list]) => ({
        category,
        permissions: (list || []).filter((p) => p.id !== '*' && !onSidebar.has(p.id)),
      }))
      .filter((group) => group.permissions.length > 0);
  }, [permissionsConfig, sections]);

  const selected = useMemo(() => new Set(value || []), [value]);
  const emit = (next) => onChange?.([...next]);

  const isPageOn = (page) => page.permissions.some((id) => selected.has(id));
  const setPage = (page, on) => {
    const next = new Set(selected);
    if (on) next.add(page.grant);
    else page.permissions.forEach((id) => next.delete(id));
    emit(next);
  };
  const setSection = (section, on) => {
    const next = new Set(selected);
    section.pages.forEach((page) => {
      if (on) { if (!page.permissions.some((id) => next.has(id))) next.add(page.grant); }
      else page.permissions.forEach((id) => next.delete(id));
    });
    emit(next);
  };
  const setPermission = (id, on) => {
    const next = new Set(selected);
    if (on) next.add(id); else next.delete(id);
    emit(next);
  };

  const q = query.trim().toLowerCase();
  const matches = (text) => !q || String(text || '').toLowerCase().includes(q);

  const sectionItems = sections
    .map((section) => {
      const pages = matches(section.title) ? section.pages : section.pages.filter((p) => matches(p.title) || matches(p.group));
      if (!pages.length) return null;
      const onCount = section.pages.filter(isPageOn).length;
      const SectionIcon = section.icon;
      return {
        key: section.key,
        label: (
          // Clicks on the checkbox must not also open/close the panel.
          <span onClick={(event) => event.stopPropagation()} className="flex items-center gap-2">
            <Checkbox
              checked={onCount === section.pages.length}
              indeterminate={onCount > 0 && onCount < section.pages.length}
              onChange={(event) => setSection(section, event.target.checked)}
            />
            {SectionIcon ? <SectionIcon size={15} className="text-gray-500" /> : null}
            <span className="font-medium">{section.title}</span>
            <Tag className="ml-1" color={onCount ? 'orange' : 'default'}>{onCount}/{section.pages.length}</Tag>
          </span>
        ),
        children: (
          <div className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
            {pages.map((page) => (
              <Tooltip
                key={page.key}
                title={`Permission: ${page.permissions.map((id) => names.get(id) || id).join(' / ')}`}
                placement="topLeft"
              >
                <Checkbox checked={isPageOn(page)} onChange={(event) => setPage(page, event.target.checked)}>
                  {page.group ? <span className="text-gray-400">{page.group} › </span> : null}
                  {page.title}
                  {page.roles?.length ? <span className="ml-1 text-[10px] text-gray-400">(owner only)</span> : null}
                </Checkbox>
              </Tooltip>
            ))}
          </div>
        ),
      };
    })
    .filter(Boolean);

  const otherItems = otherGroups
    .map((group) => {
      const permissions = matches(group.category) ? group.permissions : group.permissions.filter((p) => matches(p.name) || matches(p.id));
      if (!permissions.length) return null;
      const onCount = group.permissions.filter((p) => selected.has(p.id)).length;
      return {
        key: `other:${group.category}`,
        label: (
          <span className="flex items-center gap-2">
            <span>{group.category}</span>
            <Tag color={onCount ? 'blue' : 'default'}>{onCount}/{group.permissions.length}</Tag>
          </span>
        ),
        children: (
          <div className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
            {permissions.map((p) => (
              <Checkbox key={p.id} checked={selected.has(p.id)} onChange={(event) => setPermission(p.id, event.target.checked)}>
                {p.name}
              </Checkbox>
            ))}
          </div>
        ),
      };
    })
    .filter(Boolean);

  return (
    <div className="rounded-md border border-gray-200 p-3">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Input
          allowClear
          prefix={<SearchOutlined />}
          placeholder="Search page or permission"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="max-w-xs"
        />
        <Space size={4}>
          <Button size="small" onClick={() => emit(new Set([...selected, ...sections.flatMap((s) => s.pages.map((p) => p.grant))]))}>
            Select all pages
          </Button>
          <Button size="small" onClick={() => emit(new Set())}>Clear all</Button>
        </Space>
        <span className="text-xs text-gray-500">{selected.size} selected</span>
      </div>

      <div className="mb-2 text-xs text-gray-500">
        Sidebar pages — tick what this user should see. Pages that share one permission are ticked together.
      </div>
      <Collapse size="small" items={sectionItems} />

      {otherItems.length > 0 && (
        <>
          <div className="mb-2 mt-4 text-xs text-gray-500">
            Actions &amp; other permissions — rights inside pages (create, approve, delete…) and app access.
          </div>
          <Collapse size="small" items={otherItems} />
        </>
      )}
    </div>
  );
};

export default SidebarPermissionPicker;
