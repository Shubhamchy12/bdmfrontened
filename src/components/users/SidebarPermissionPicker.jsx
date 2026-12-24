import { useMemo, useState } from 'react';
import { Button, Checkbox, Collapse, Input, Space, Tag } from 'antd';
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

const SidebarPermissionPicker = ({ value = [], onChange, permissionsConfig = {}, role }) => {
  const [query, setQuery] = useState('');

  const names = useMemo(() => {
    const map = new Map();
    Object.values(permissionsConfig).forEach((list) => (list || []).forEach((p) => map.set(p.id, p.name)));
    return map;
  }, [permissionsConfig]);

  const known = useMemo(() => new Set([...names.keys()].filter((id) => id !== '*')), [names]);
  // Pages this role can see in the sidebar; the full list decides which permissions
  // belong to a page of their own.
  const sections = useMemo(() => buildSidebarPermissionSections(known, role), [known, role]);
  const allSections = useMemo(() => buildSidebarPermissionSections(known), [known]);
  const pageGrants = useMemo(
    () => new Set(allSections.flatMap((s) => s.pages.map((p) => p.grant))),
    [allSections],
  );

  // Only sidebar pages are listed. Rights inside pages (create, approve, delete…)
  // are not shown here; they come with the role preset and are kept as they are.

  const selected = useMemo(() => new Set(value || []), [value]);
  const emit = (next) => onChange?.([...next]);

  // A page counts as ticked by its own permission, or by an extra one it accepts that
  // is not another page's main permission. So ticking Dealer Master does not also tick
  // Employee Targets, and unticking a page never removes another page's permission.
  const ownPermissions = (page) => page.permissions.filter((id) => id === page.grant || !pageGrants.has(id));
  const isPageOn = (page) => ownPermissions(page).some((id) => selected.has(id));
  const setPage = (page, on) => {
    const next = new Set(selected);
    if (on) next.add(page.grant);
    else ownPermissions(page).forEach((id) => next.delete(id));
    emit(next);
  };
  const setSection = (section, on) => {
    const next = new Set(selected);
    section.pages.forEach((page) => {
      if (on) { if (!ownPermissions(page).some((id) => next.has(id))) next.add(page.grant); }
      else ownPermissions(page).forEach((id) => next.delete(id));
    });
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
              <Checkbox key={page.key} checked={isPageOn(page)} onChange={(event) => setPage(page, event.target.checked)}>
                {page.group ? <span className="text-gray-400">{page.group} › </span> : null}
                {page.title}
                {page.roles?.length ? <span className="ml-1 text-[10px] text-gray-400">(owner only)</span> : null}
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
          {/* Unticks every listed page; in-page rights from the role preset stay. */}
          <Button
            size="small"
            onClick={() => {
              const next = new Set(selected);
              sections.forEach((s) => s.pages.forEach((p) => ownPermissions(p).forEach((id) => next.delete(id))));
              emit(next);
            }}
          >
            Clear all
          </Button>
        </Space>
        <span className="text-xs text-gray-500">{sections.reduce((n, s) => n + s.pages.filter(isPageOn).length, 0)} pages selected</span>
      </div>

      <div className="mb-2 text-xs text-gray-500">
        Sidebar pages — tick what this user should see.
      </div>
      <Collapse size="small" items={sectionItems} />
    </div>
  );
};

export default SidebarPermissionPicker;
