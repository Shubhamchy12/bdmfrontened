import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button, DatePicker, Empty, Form, Input, Modal, Select, Spin, Tag, Tooltip, message } from 'antd';
import {
  CalendarOutlined, CheckOutlined, ClockCircleOutlined, CloseOutlined, EnvironmentOutlined, FileTextOutlined,
  FireOutlined, PhoneOutlined, ReloadOutlined, SearchOutlined, TeamOutlined, UserOutlined, WhatsAppOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import crmService from '../../services/crmService.js';
import { subscribeToLeadEvents } from '../../services/leadEventStream.js';
import { useAuth } from '../../context/AuthContext.jsx';

const availabilityOptions = ['available', 'busy', 'attending', 'travelling', 'on_break', 'offline']
  .map((value) => ({ value, label: value.replace('_', ' ') }));
const AVAILABILITY_META = {
  available: { color: '#16a34a' },
  busy: { color: '#dc2626' },
  attending: { color: '#7c3aed' },
  travelling: { color: '#2563eb' },
  on_break: { color: '#d97706' },
  offline: { color: '#9ca3af' },
};
const PRIORITY_META = {
  hot: { label: 'Hot', color: '#dc2626' },
  high: { label: 'High', color: '#ea580c' },
  medium: { label: 'Medium', color: '#2563eb' },
  low: { label: 'Low', color: '#64748b' },
};
const PriorityPill = ({ priority }) => {
  const meta = PRIORITY_META[priority] || { label: priority || '—', color: '#64748b' };
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold"
      style={{ color: meta.color, background: `${meta.color}12`, border: `1px solid ${meta.color}33` }}>
      {priority === 'hot' && <FireOutlined />}{meta.label}
    </span>
  );
};
const Avatar = ({ name }) => (
  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-orange-50 text-sm font-bold text-[#FF5F03]">
    {String(name || '?').trim().charAt(0).toUpperCase() || '?'}
  </span>
);
// wa.me needs the country code; add 91 to a bare 10-digit Indian number.
const waNumber = (phone) => {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length === 10 ? `91${digits}` : digits;
};
// Every place this customer can be visited: the main address first, then the saved sites.
const leadSites = (lead) => {
  if (!lead) return [];
  const main = (lead.address || lead.city)
    ? [{ _id: 'main', label: 'Main address', address: lead.address || '', city: lead.city || '', pinCode: lead.pinCode || '', isMain: true }]
    : [];
  return [...main, ...(lead.sites || [])];
};
const siteText = (site) => [site.address, site.city, site.pinCode].filter(Boolean).join(', ');
const siteMapUrl = (site, lead) => site.mapLink
  || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(siteText(site) || lead?.city || lead?.name || '')}`;
const visitNext = {
  scheduled: ['travelling', 'cancelled', 'no_show'],
  travelling: ['arrived', 'cancelled'],
  arrived: ['attending', 'cancelled', 'no_show'],
  attending: ['completed', 'cancelled'],
};

const SELeadApp = () => {
  const { hasPermission, activeBranchId } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const deepLinkId = searchParams.get('lead');
  const navigate = useNavigate();
  const canQuote = hasPermission('quotation.management');
  const [inbox, setInbox] = useState({ pendingAcceptance: [], active: [], total: 0 });
  const [availability, setAvailability] = useState({ status: 'offline', reason: '' });
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [streamState, setStreamState] = useState('connecting');
  const [declineLead, setDeclineLead] = useState(null);
  const [declineReason, setDeclineReason] = useState('');
  const [followupLead, setFollowupLead] = useState(null);
  const [visitLead, setVisitLead] = useState(null);
  const [followupForm] = Form.useForm();
  const [visitForm] = Form.useForm();
  const [sitesLead, setSitesLead] = useState(null);
  const [sitesSaving, setSitesSaving] = useState(false);
  const [sitesForm] = Form.useForm();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  // Ticks so the "respond in N min" countdown on new leads stays current.
  const [now, setNow] = useState(() => dayjs());
  useEffect(() => {
    const timer = setInterval(() => setNow(dayjs()), 30000);
    return () => clearInterval(timer);
  }, []);
  const canRespond = hasPermission('lead.respond');
  const canFollowup = hasPermission('lead.followup');
  const canConvert = hasPermission('lead.convert');

  const loadDetail = useCallback(async (id) => {
    if (!id) return;
    try {
      const response = await crmService.getLead(id);
      if (response.success) {
        setSelected(response.data);
        if (new URLSearchParams(window.location.search).get('lead') !== String(id)) {
          setSearchParams({ lead: id }, { replace: true });
        }
      }
    } catch (error) { message.error(error.message); }
  }, [setSearchParams]);

  const refresh = useCallback(async ({ quiet = false } = {}) => {
    if (!quiet) setLoading(true);
    try {
      const [leadResponse, availabilityResponse] = await Promise.all([
        crmService.getMyLeads(),
        crmService.getMyLeadAvailability(),
      ]);
      if (leadResponse.success) setInbox(leadResponse.data);
      if (availabilityResponse.success) setAvailability(availabilityResponse.data);
      if (deepLinkId) await loadDetail(deepLinkId);
    } catch (error) {
      if (!quiet) message.error(error.message);
    } finally { if (!quiet) setLoading(false); }
  }, [deepLinkId, loadDetail]);

  useEffect(() => { refresh(); }, [activeBranchId, refresh]);
  useEffect(() => subscribeToLeadEvents({
    onStateChange: setStreamState,
    onEvent: ({ event, data }) => {
      if (event === 'ready') return;
      refresh({ quiet: true });
      if (selected?._id && (!data?.leadId || String(data.leadId) === String(selected._id))) loadDetail(selected._id);
    },
  }), [activeBranchId, loadDetail, refresh, selected?._id]);
  useEffect(() => {
    if (streamState === 'connected') return undefined;
    const timer = setInterval(() => refresh({ quiet: true }), 20000);
    return () => clearInterval(timer);
  }, [refresh, streamState]);

  const respond = async (lead, accepted) => {
    try {
      if (accepted) await crmService.acceptLead(lead._id, { expectedVersion: lead.assignmentVersion || 0 });
      else await crmService.declineLead(lead._id, { reason: declineReason, expectedVersion: lead.assignmentVersion || 0 });
      message.success(accepted ? 'Lead accepted' : 'Lead declined');
      setDeclineLead(null); setDeclineReason('');
      await refresh({ quiet: true });
      if (selected?._id === lead._id) setSelected(null);
    } catch (error) { message.error(error.message); }
  };

  const updateAvailability = async (status) => {
    try {
      const response = await crmService.updateMyLeadAvailability({ status, reason: availability.reason || '' });
      if (response.success) setAvailability(response.data);
    } catch (error) { message.error(error.message); }
  };

  const saveFollowup = async () => {
    try {
      const values = await followupForm.validateFields();
      if (values.nextFollowupDate) values.nextFollowupDate = values.nextFollowupDate.toISOString();
      await crmService.addFollowup(followupLead._id, values);
      message.success('Follow-up saved');
      setFollowupLead(null); followupForm.resetFields();
      await refresh({ quiet: true });
      if (selected?._id === followupLead._id) await loadDetail(followupLead._id);
    } catch (error) { if (!error.errorFields) message.error(error.message); }
  };

  const saveVisit = async () => {
    try {
      const values = await visitForm.validateFields();
      values.scheduledAt = values.scheduledAt.toISOString();
      values.location = { address: values.address || '' };
      delete values.address;
      await crmService.createLeadVisit(visitLead._id, values);
      message.success('Visit scheduled');
      setVisitLead(null); visitForm.resetFields();
      await loadDetail(visitLead._id);
    } catch (error) { if (!error.errorFields) message.error(error.message); }
  };

  // Sites: a customer with several locations (home, shop, new project ...).
  const openSites = (lead) => {
    sitesForm.setFieldsValue({ sites: (lead.sites || []).map((site) => ({ ...site })) });
    setSitesLead(lead);
  };
  const saveSites = async () => {
    try {
      const values = await sitesForm.validateFields();
      setSitesSaving(true);
      const response = await crmService.updateLeadSites(sitesLead._id, values.sites || []);
      message.success('Sites saved');
      const saved = response?.data || [];
      setInbox((box) => ({
        ...box,
        active: (box.active || []).map((lead) => (lead._id === sitesLead._id ? { ...lead, sites: saved } : lead)),
        pendingAcceptance: (box.pendingAcceptance || []).map((lead) => (lead._id === sitesLead._id ? { ...lead, sites: saved } : lead)),
      }));
      if (selected?._id === sitesLead._id) setSelected((current) => ({ ...current, sites: saved }));
      setSitesLead(null);
    } catch (error) {
      if (!error.errorFields) message.error(error?.response?.data?.message || error.message);
    } finally { setSitesSaving(false); }
  };

  const transitionVisit = async (visit, status) => {
    try {
      await crmService.updateLeadVisitStatus(selected._id, visit._id, { status });
      await loadDetail(selected._id);
    } catch (error) { message.error(error.message); }
  };

  if (loading) return <div className="min-h-[60vh] grid place-items-center"><Spin size="large" /></div>;

  const pending = inbox.pendingAcceptance || [];
  const active = inbox.active || [];
  const isDueToday = (lead) => lead.nextFollowupDate && dayjs(lead.nextFollowupDate).isBefore(dayjs().endOf('day'));
  const counts = {
    all: active.length,
    hot: active.filter((lead) => lead.priority === 'hot' || lead.priority === 'high').length,
    due: active.filter(isDueToday).length,
    quoted: active.filter((lead) => lead.quotationNumber).length,
  };
  const term = search.trim().toLowerCase();
  const shown = active.filter((lead) => {
    if (filter === 'hot' && !(lead.priority === 'hot' || lead.priority === 'high')) return false;
    if (filter === 'due' && !isDueToday(lead)) return false;
    if (filter === 'quoted' && !lead.quotationNumber) return false;
    if (!term) return true;
    return [lead.name, lead.phone, lead.leadNumber, lead.city, lead.businessName]
      .some((value) => String(value || '').toLowerCase().includes(term));
  });
  const availabilityMeta = AVAILABILITY_META[availability.status] || AVAILABILITY_META.offline;
  const closeDetail = () => { setSelected(null); setSearchParams({}, { replace: true }); };

  return (
    <div className="max-w-6xl mx-auto pb-20">
      {/* Availability and refresh: small, on their own in the top-right corner. */}
      <div className="mb-2 flex items-center justify-end gap-1.5">
        <span className="text-[11px] text-gray-500">My status</span>
        <Select
          size="small"
          value={availability.status}
          onChange={updateAvailability}
          className="w-32"
          popupMatchSelectWidth={false}
          options={availabilityOptions.map((option) => ({
            ...option,
            label: (
              <span className="inline-flex items-center gap-1.5 text-xs capitalize">
                <span className="inline-block h-2 w-2 rounded-full" style={{ background: (AVAILABILITY_META[option.value] || AVAILABILITY_META.offline).color }} />
                {option.label}
              </span>
            ),
          }))}
        />
        <Tooltip title="Refresh"><Button size="small" icon={<ReloadOutlined />} onClick={() => refresh()} /></Tooltip>
      </div>
      {/* One strip: title + live state and the key numbers. */}
      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 shadow-sm xl:flex-nowrap">
        <div className="flex shrink-0 items-center gap-3 pr-2">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-orange-50 text-xl text-[#FF5F03]"><UserOutlined /></span>
          <div>
            <h1 className="m-0 text-xl font-bold text-gray-900">My Leads</h1>
            <div className="mt-0.5 flex items-center gap-1.5 text-xs text-gray-500">
              <span className={`inline-block h-2 w-2 rounded-full ${streamState === 'connected' ? 'bg-green-500' : 'bg-amber-400'}`} />
              {streamState === 'connected' ? 'Live updates on' : 'Auto refresh every 20 sec'}
            </div>
          </div>
        </div>
        {/* Key numbers, in the same strip */}
        <div className="grid min-w-0 flex-1 grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { label: 'Waiting for you', value: pending.length, icon: <ClockCircleOutlined />, color: '#ea580c' },
            { label: 'Active leads', value: active.length, icon: <TeamOutlined />, color: '#2563eb' },
            { label: 'Follow-up due', value: counts.due, icon: <CalendarOutlined />, color: '#dc2626' },
            { label: 'Quotation sent', value: counts.quoted, icon: <FileTextOutlined />, color: '#16a34a' },
          ].map((stat) => (
            <div key={stat.label} className="flex min-w-0 items-center gap-2 rounded-lg border border-gray-100 px-3 py-2">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-sm" style={{ color: stat.color, backgroundColor: `${stat.color}14` }}>{stat.icon}</span>
              <div className="min-w-0">
                <div className="truncate text-[11px] font-medium text-gray-500">{stat.label}</div>
                <div className="text-lg font-bold leading-tight text-gray-900">{stat.value}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
      {availability.status !== 'available' && (
        <div className="mb-4 rounded-lg border px-4 py-2 text-xs" style={{ borderColor: `${availabilityMeta.color}55`, background: `${availabilityMeta.color}10`, color: '#374151' }}>
          Aapka status <strong className="capitalize">{availability.status?.replace('_', ' ')}</strong> hai. Naye leads paane ke liye status <strong>Available</strong> karein.
        </div>
      )}

      {/* New leads waiting for accept / decline */}
      {pending.length > 0 && (
        <section className="mb-6">
          <div className="mb-2 flex items-center gap-2">
            <span className="relative flex h-2.5 w-2.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-orange-400 opacity-75" /><span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-orange-500" /></span>
            <h2 className="m-0 text-sm font-semibold text-gray-900">New leads, accept karein ({pending.length})</h2>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {pending.map((lead) => {
              const left = lead.acceptanceDeadlineAt ? dayjs(lead.acceptanceDeadlineAt).diff(now, 'minute') : null;
              return (
                <div key={lead._id} role="button" tabIndex={0} onClick={() => loadDetail(lead._id)}
                  className="cursor-pointer rounded-xl border border-orange-200 border-l-4 border-l-[#FF5F03] bg-white p-4 shadow-sm transition hover:shadow-md">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar name={lead.name} />
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-gray-900">{lead.name}</div>
                        <div className="truncate text-xs text-gray-500">{lead.leadNumber} · {lead.city || 'City not given'}</div>
                      </div>
                    </div>
                    <PriorityPill priority={lead.priority} />
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-600">
                    <span><PhoneOutlined className="mr-1 text-gray-400" />{lead.phone}</span>
                    {lead.interestedIn?.length > 0 && <span className="truncate">Interested: {lead.interestedIn.slice(0, 2).join(', ')}</span>}
                  </div>
                  {left !== null && (
                    <div className={`mt-2 inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium ${left <= 5 ? 'bg-red-50 text-red-600' : 'bg-amber-50 text-amber-700'}`}>
                      <ClockCircleOutlined />
                      {left > 0 ? `${left} min mein respond karein` : 'Time over, jaldi respond karein'}
                    </div>
                  )}
                  {canRespond && (
                    <div className="mt-3 flex gap-2" onClick={(event) => event.stopPropagation()}>
                      <Button type="primary" icon={<CheckOutlined />} style={{ background: '#16a34a', borderColor: '#16a34a' }} onClick={() => respond(lead, true)}>Accept</Button>
                      <Button danger icon={<CloseOutlined />} onClick={() => setDeclineLead(lead)}>Decline</Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Active leads with search and quick filters */}
      <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="m-0 text-base font-semibold text-gray-900">Active leads <span className="text-xs font-normal text-gray-400">{shown.length} of {active.length}</span></h2>
          <Input allowClear prefix={<SearchOutlined className="text-gray-400" />} placeholder="Name, mobile, lead no., city" value={search} onChange={(event) => setSearch(event.target.value)} className="sm:max-w-xs" />
        </div>
        <div className="mb-4 flex flex-wrap gap-2">
          {[['all', 'All'], ['hot', 'Hot / High'], ['due', 'Follow-up due'], ['quoted', 'Quotation sent']].map(([key, label]) => (
            <button key={key} type="button" onClick={() => setFilter(key)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition"
              style={filter === key ? { background: '#0f2b5b', color: '#fff', borderColor: '#0f2b5b' } : { background: '#fff', color: '#374151', borderColor: '#e5e7eb' }}>
              {label}
              <span className={`rounded-full px-1.5 text-[11px] font-semibold ${filter === key ? 'bg-white/20' : 'bg-gray-100 text-gray-500'}`}>{counts[key]}</span>
            </button>
          ))}
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((lead) => {
            const due = isDueToday(lead);
            const sites = leadSites(lead);
            return (
              <div key={lead._id} role="button" tabIndex={0} onClick={() => loadDetail(lead._id)}
                className="group flex cursor-pointer flex-col overflow-hidden rounded-xl border border-gray-200 bg-white transition hover:border-orange-300 hover:shadow-md"
                style={{ borderTop: `3px solid ${(PRIORITY_META[lead.priority] || PRIORITY_META.low).color}` }}>
                <div className="p-4 pb-3">
                  {/* Name, lead no., priority */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar name={lead.name} />
                      <div className="min-w-0">
                        <div className="truncate text-[15px] font-semibold text-gray-900" title={lead.name}>{lead.name}</div>
                        <div className="truncate text-xs text-gray-500">{lead.leadNumber}{lead.businessName ? ` · ${lead.businessName}` : ''}</div>
                      </div>
                    </div>
                    <PriorityPill priority={lead.priority} />
                  </div>

                  {/* Contact and interest */}
                  <div className="mt-3 space-y-1 text-xs text-gray-600">
                    <div className="flex items-center gap-1.5"><PhoneOutlined className="text-gray-400" /><span className="font-medium text-gray-800">{lead.phone || '—'}</span></div>
                    {(lead.remarks || (lead.interestedIn || []).length > 0) && (
                      <div className="truncate" title={lead.remarks || (lead.interestedIn || []).join(', ')}>
                        <span className="text-gray-400">Interest: </span>{lead.remarks || (lead.interestedIn || []).join(', ')}
                      </div>
                    )}
                  </div>

                  {/* Sites: one chip per location, opens the map */}
                  {sites.length > 0 ? (
                    <div className="mt-2 flex flex-wrap gap-1" onClick={(event) => event.stopPropagation()}>
                      {sites.slice(0, 3).map((site) => (
                        <a key={site._id} href={siteMapUrl(site, lead)} target="_blank" rel="noreferrer" title={siteText(site) || site.mapLink}
                          className="inline-flex max-w-full items-center gap-1 truncate rounded-md border border-gray-200 bg-gray-50 px-2 py-0.5 text-[11px] text-gray-700 no-underline hover:border-orange-300 hover:text-[#FF5F03]">
                          <EnvironmentOutlined />{site.label || site.city || 'Site'}
                        </a>
                      ))}
                      {sites.length > 3 && <span className="rounded-md bg-gray-100 px-2 py-0.5 text-[11px] text-gray-500">+{sites.length - 3} more</span>}
                    </div>
                  ) : (
                    <div className="mt-2 text-[11px] text-gray-400"><EnvironmentOutlined /> No address yet</div>
                  )}

                  {/* Status, follow-up, quotation */}
                  <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium capitalize text-slate-700">{lead.status?.replaceAll('_', ' ') || '—'}</span>
                    {lead.nextFollowupDate && (
                      <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium ${due ? 'bg-red-50 text-red-600' : 'bg-blue-50 text-blue-700'}`}>
                        <CalendarOutlined />{due ? 'Due ' : ''}{dayjs(lead.nextFollowupDate).format('DD MMM, hh:mm A')}
                      </span>
                    )}
                    {lead.quotationNumber && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-green-50 px-2 py-0.5 font-medium text-green-700"><FileTextOutlined />{lead.quotationNumber}</span>
                    )}
                  </div>
                </div>

                {/* Actions */}
                <div className="mt-auto flex items-center gap-1.5 border-t border-gray-100 bg-gray-50/60 px-3 py-2" onClick={(event) => event.stopPropagation()}>
                  <Tooltip title={`Call ${lead.phone}`}><Button size="small" shape="circle" icon={<PhoneOutlined />} href={`tel:${lead.phone}`} /></Tooltip>
                  <Tooltip title="WhatsApp"><Button size="small" shape="circle" icon={<WhatsAppOutlined style={{ color: '#16a34a' }} />} href={`https://wa.me/${waNumber(lead.phone)}`} target="_blank" /></Tooltip>
                  {canFollowup && <Tooltip title="Sites / locations"><Button size="small" shape="circle" icon={<EnvironmentOutlined />} onClick={() => openSites(lead)} /></Tooltip>}
                  <span className="flex-1" />
                  {canFollowup && <Button size="small" onClick={() => setFollowupLead(lead)}>Follow-up</Button>}
                  {canFollowup && <Button size="small" onClick={() => setVisitLead(lead)}>Visit</Button>}
                  {canQuote && (
                    <Button size="small" type="primary" style={{ background: '#FF5F03', borderColor: '#FF5F03' }} onClick={() => navigate(`/sales-purchase/quotation-manager?fromLead=${lead._id}`)}>
                      {lead.quotationNumber ? 'New quote' : 'Quote'}
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        {!shown.length && (
          <Empty className="py-8" image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={active.length ? 'Is filter mein koi lead nahi' : 'Abhi koi active lead nahi hai'} />
        )}
      </section>

      {/* Lead detail */}
      <Modal open={!!selected} onCancel={closeDetail} footer={null} width={760}
        title={selected ? (
          <div className="flex items-center gap-3 pr-6">
            <Avatar name={selected.name} />
            <div className="min-w-0">
              <div className="truncate text-base font-semibold text-gray-900">{selected.name}</div>
              <div className="text-xs font-normal text-gray-500">{selected.leadNumber}</div>
            </div>
          </div>
        ) : ''}>
        {selected && <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium capitalize text-slate-700">{selected.status?.replaceAll('_', ' ')}</span>
            <PriorityPill priority={selected.priority} />
            {(selected.leadChannel || selected.customerType) && <Tag color="blue" className="capitalize">{String(selected.leadChannel || selected.customerType).replaceAll('_', ' ')}</Tag>}
            {selected.leadSource && <Tag color="purple">{selected.leadSource}</Tag>}
          </div>

          <div className="grid grid-cols-1 gap-x-6 gap-y-2 rounded-lg border border-gray-100 bg-gray-50 p-3 text-sm sm:grid-cols-2">
            {[
              ['Mobile', selected.phone],
              ['City', selected.city],
              ['Address', selected.address],
              ['Campaign', selected.campaign],
              ['Interested in', (selected.interestedIn || []).join(', ')],
              ['Est. area', selected.estimatedArea ? `${selected.estimatedArea} sq.ft` : ''],
              ['Next follow-up', selected.nextFollowupDate ? dayjs(selected.nextFollowupDate).format('DD MMM YYYY, hh:mm A') : ''],
              ['Quotation', selected.quotationNumber],
            ].map(([label, value]) => (
              <div key={label} className="flex justify-between gap-3 border-b border-gray-100 pb-1">
                <span className="shrink-0 text-gray-400">{label}</span>
                <span className="text-right font-medium text-gray-800">{value || '—'}</span>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <Button href={`tel:${selected.phone}`} icon={<PhoneOutlined />}>Call</Button>
            <Button href={`https://wa.me/${waNumber(selected.phone)}`} target="_blank" icon={<WhatsAppOutlined style={{ color: '#16a34a' }} />}>WhatsApp</Button>
            {canFollowup && <Button onClick={() => setFollowupLead(selected)}>Add follow-up</Button>}
            {canFollowup && <Button onClick={() => setVisitLead(selected)}>Schedule visit</Button>}
            {canQuote && <Button type="primary" style={{ background: '#FF5F03', borderColor: '#FF5F03' }} onClick={() => navigate(`/sales-purchase/quotation-manager?fromLead=${selected._id}`)}>Quotation</Button>}
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="m-0 text-sm font-semibold text-gray-900">Sites <span className="text-xs font-normal text-gray-400">({leadSites(selected).length})</span></h3>
              {canFollowup && <Button size="small" icon={<EnvironmentOutlined />} onClick={() => openSites(selected)}>Manage sites</Button>}
            </div>
            {leadSites(selected).length ? (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {leadSites(selected).map((site) => (
                  <div key={site._id} className="rounded-lg border border-gray-200 p-3 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold text-gray-800">{site.label || 'Site'}{site.isMain ? <Tag className="ml-1 mr-0 text-[10px]">Main</Tag> : null}</span>
                      <a href={siteMapUrl(site, selected)} target="_blank" rel="noreferrer" className="shrink-0 text-[#FF5F03]"><EnvironmentOutlined /> Map</a>
                    </div>
                    <div className="mt-1 text-gray-600">{siteText(site) || site.mapLink || '—'}</div>
                    {(site.contactName || site.contactPhone) && (
                      <div className="mt-1 text-gray-500">
                        Contact: {site.contactName || ''}{site.contactPhone ? <a href={`tel:${site.contactPhone}`} className="ml-1">{site.contactPhone}</a> : null}
                      </div>
                    )}
                    {site.notes && <div className="mt-1 text-gray-400">{site.notes}</div>}
                  </div>
                ))}
              </div>
            ) : <div className="text-xs text-gray-400">Koi address / site nahi hai. "Manage sites" se jodiye.</div>}
          </div>

          <div>
            <h3 className="mb-2 text-sm font-semibold text-gray-900">Visits</h3>
            {(selected.visits || []).length ? (selected.visits || []).map((visit) => (
              <div key={visit._id} className="mb-2 rounded-lg border border-gray-200 p-3 text-sm">
                <div className="flex justify-between"><span className="font-medium">{dayjs(visit.scheduledAt).format('DD MMM, hh:mm A')}</span><Tag className="mr-0 capitalize">{visit.status?.replace('_', ' ')}</Tag></div>
                <div className="text-xs text-gray-500">{visit.location?.address || visit.remarks || 'No location details'}</div>
                {(visitNext[visit.status] || []).length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">{(visitNext[visit.status] || []).map((status) => <Button size="small" key={status} className="capitalize" onClick={() => transitionVisit(visit, status)}>{status.replace('_', ' ')}</Button>)}</div>
                )}
              </div>
            )) : <div className="text-xs text-gray-400">Koi visit schedule nahi hai.</div>}
          </div>

          <div>
            <h3 className="mb-2 text-sm font-semibold text-gray-900">Activity</h3>
            <div className="max-h-56 space-y-3 overflow-auto pl-1">
              {(selected.activities || []).map((activity) => (
                <div key={activity._id} className="relative border-l-2 border-orange-200 pl-3 text-xs">
                  <span className="absolute -left-[5px] top-1 h-2 w-2 rounded-full bg-[#FF5F03]" />
                  <div className="text-gray-800">{activity.summary}</div>
                  <div className="text-gray-400">{dayjs(activity.createdAt).format('DD MMM, hh:mm A')} · {activity.actorName || 'System'}</div>
                </div>
              ))}
              {!(selected.activities || []).length && <div className="text-xs text-gray-400">Abhi koi activity nahi.</div>}
            </div>
          </div>
        </div>}
      </Modal>

      <Modal open={!!declineLead} title="Decline lead" onCancel={() => setDeclineLead(null)} onOk={() => respond(declineLead, false)} okButtonProps={{ danger: true, disabled: !declineReason.trim() }}>
        <Input.TextArea value={declineReason} onChange={(event) => setDeclineReason(event.target.value)} placeholder="Reason is required" />
      </Modal>
      <Modal open={!!followupLead} title="Record follow-up" onCancel={() => setFollowupLead(null)} onOk={saveFollowup} width={640}>
        <Form form={followupForm} layout="vertical"><Form.Item name="outcome" label="Outcome" rules={[{ required: true }]}><Select options={['interested', 'not_interested', 'callback', ...(canConvert ? ['converted'] : []), 'no_response', 'visit_scheduled', 'quotation_sent'].map((value) => ({ value, label: value.replaceAll('_', ' ') }))} /></Form.Item><Form.Item name="notes" label="Notes"><Input.TextArea /></Form.Item><Form.Item name="nextFollowupDate" label="Next follow-up"><DatePicker showTime className="w-full" /></Form.Item></Form>
      </Modal>
      <Modal open={!!visitLead} title="Schedule visit" onCancel={() => setVisitLead(null)} onOk={saveVisit} width={580}>
        <Form form={visitForm} layout="vertical">
          <Form.Item name="scheduledAt" label="Schedule" rules={[{ required: true }]}><DatePicker showTime className="w-full" /></Form.Item>
          {leadSites(visitLead).length > 0 && (
            <Form.Item label="Which site?">
              <Select
                placeholder="Pick one of the customer's sites"
                allowClear
                options={leadSites(visitLead).map((site) => ({ value: site._id, label: `${site.label || 'Site'}${siteText(site) ? ` · ${siteText(site)}` : ''}` }))}
                onChange={(id) => {
                  const site = leadSites(visitLead).find((s) => s._id === id);
                  visitForm.setFieldsValue({ address: site ? `${site.label ? `${site.label}: ` : ''}${siteText(site) || site.mapLink || ''}` : '' });
                }}
              />
            </Form.Item>
          )}
          <Form.Item name="address" label="Location"><Input placeholder="Address of the visit" /></Form.Item>
          <Form.Item name="remarks" label="Remarks"><Input.TextArea /></Form.Item>
        </Form>
      </Modal>

      {/* Sites: several locations for one customer */}
      <Modal open={!!sitesLead} onCancel={() => setSitesLead(null)} onOk={saveSites} okText="Save sites" confirmLoading={sitesSaving} width={720} destroyOnHidden
        title={sitesLead ? <span><EnvironmentOutlined className="mr-2 text-[#FF5F03]" />Sites of {sitesLead.name}</span> : ''}>
        {sitesLead && (sitesLead.address || sitesLead.city) && (
          <div className="mb-3 rounded-lg border border-gray-100 bg-gray-50 px-3 py-2 text-xs text-gray-600">
            <b>Main address:</b> {[sitesLead.address, sitesLead.city, sitesLead.pinCode].filter(Boolean).join(', ')}
          </div>
        )}
        <Form form={sitesForm} layout="vertical">
          <Form.List name="sites">
            {(fields, { add, remove }) => (
              <div className="space-y-3">
                {fields.map(({ key, name, ...rest }, index) => (
                  <div key={key} className="rounded-lg border border-gray-200 p-3">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-sm font-semibold text-gray-700">Site {index + 1}</span>
                      <Button size="small" danger type="text" onClick={() => remove(name)}>Remove</Button>
                    </div>
                    <Form.Item {...rest} name={[name, '_id']} hidden><Input /></Form.Item>
                    <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-3">
                      <Form.Item {...rest} name={[name, 'label']} label="Site name" className="mb-2"><Input placeholder="e.g. New house, Shop, Farm house" maxLength={60} /></Form.Item>
                      <Form.Item {...rest} name={[name, 'city']} label="City / area" className="mb-2"><Input maxLength={80} /></Form.Item>
                      <Form.Item {...rest} name={[name, 'pinCode']} label="Pincode" className="mb-2"><Input maxLength={10} /></Form.Item>
                    </div>
                    <Form.Item {...rest} name={[name, 'address']} label="Address" className="mb-2"><Input.TextArea rows={2} maxLength={400} /></Form.Item>
                    <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-3">
                      <Form.Item {...rest} name={[name, 'mapLink']} label="Google Maps link" className="mb-2"
                        rules={[{ pattern: /^https?:\/\//i, message: 'Paste a link starting with https://' }]}>
                        <Input placeholder="https://maps.app.goo.gl/..." maxLength={500} />
                      </Form.Item>
                      <Form.Item {...rest} name={[name, 'contactName']} label="Contact at site" className="mb-2"><Input maxLength={80} /></Form.Item>
                      <Form.Item {...rest} name={[name, 'contactPhone']} label="Contact mobile" className="mb-2"><Input maxLength={20} /></Form.Item>
                    </div>
                    <Form.Item {...rest} name={[name, 'notes']} label="Notes" className="mb-0"><Input placeholder="e.g. 2nd floor, 1200 sq.ft flooring" maxLength={300} /></Form.Item>
                  </div>
                ))}
                {fields.length < 20 && (
                  <Button type="dashed" block icon={<EnvironmentOutlined />} onClick={() => add({ label: '', address: '', city: '', pinCode: '', mapLink: '' })}>
                    Add site
                  </Button>
                )}
                {!fields.length && <div className="text-center text-xs text-gray-400">No extra sites yet. Add one for every location of this customer.</div>}
              </div>
            )}
          </Form.List>
        </Form>
      </Modal>
    </div>
  );
};

export default SELeadApp;
