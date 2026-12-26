import {
  Printer,
  Home,
  Users,
  Package,
  Tag,
  DollarSign,
  ShoppingCart,
  Truck,
  Warehouse,
  FileText,
  UserCog,
  BarChart2,
  Settings,
  MapPin,
  Calendar,
  CreditCard,
  Receipt,
  Archive,
  PieChart,
  Target,
  CheckCircle,
  PackageCheck,
  Percent,
  BarChart,
  ClipboardList,
  MapPinCheck,
  RefreshCw,
  FileCheck,
  Users2,
  Wallet,
  LineChart,
  Download,
  Activity,
  Layers,
  LogOut,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  FolderSync,
  Gift,
  MessageCircle,
  History,
  BookMarked,
  Smartphone,
  Building2,
  Clock,
  Briefcase,
  ReceiptIcon,
  Globe,
  Image,
  Megaphone,
  UserPlus,
  FileSignature,
  Landmark,
  Store,
  Wrench,
  CircleUserRound,
  Star,
} from 'lucide-react';

/**
 * BDMTILES Sidebar Menu Configuration
 *
 * A top-level module has: id, title, icon, group, hasSubmenu, items (or path + permission).
 * `group` is the heading the sidebar shows above a run of related modules.
 * Items can nest one more level (e.g. Masters > Products & Pricing > Product Master);
 * a nested group is just an item with hasSubmenu and its own items.
 *
 * Rules of thumb for this file:
 *  - A module holds at most ~8 direct entries. Longer lists get sub-groups.
 *  - Do not list a page that only renders a "coming soon" placeholder.
 *  - A page appears in exactly one place.
 */

const menuConfig = {
  dashboard: {
    id: 'dashboard',
    title: 'Dashboard',
    icon: Home,
    path: '/dashboard',
    permission: 'dashboard.view',
    group: 'Main',
  },
  approvals: {
    id: 'approvals',
    title: 'Approvals',
    icon: CheckCircle,
    path: '/approvals',
    permission: 'dashboard.view',
    group: 'Main',
  },

  // ───────────────────────── Setup ─────────────────────────
  masters: {
    id: 'masters',
    title: 'Master Data',
    icon: Package,
    hasSubmenu: true,
    group: 'Setup',
    modulePermissions: ['product.master', 'products.view', 'price.list', 'dealer.discounts', 'category.setup', 'dealer.type', 'dealer.category', 'region.master', 'route.master', 'company.master', 'branch.master', 'warehouse.master', 'vehicle.master', 'dealer.master', 'customer.master', 'supplier.master', 'dealer.employee.targets.view', 'stock.view', 'products.create', 'products.update', 'products.delete', 'customer.view', 'vehicle.view'],
    items: [
      {
        id: 'masters-products',
        title: 'Products & Pricing',
        icon: Package,
        hasSubmenu: true,
        items: [
          { id: 'product-master', title: 'Product Master', icon: Package, path: '/masters/products', permissions: ['product.master', 'products.view', 'products.create', 'products.update', 'products.delete'], roleGrants: { finance_manager: 'products.create', sales_executive: 'products.view' } },
          { id: 'category-master', title: 'Brand & Category Setup', icon: Archive, path: '/masters/categories', permission: 'category.setup', excludeRoles: ['sales_executive', 'finance_manager'] },
          { id: 'price-list', title: 'Price List', icon: Tag, path: '/masters/price-list', permission: 'price.list', excludeRoles: ['finance_manager', 'sales_executive'] },
          { id: 'dealer-product-pricing', title: 'Dealer Product Pricing', icon: DollarSign, path: '/masters/dealer-product-pricing', permission: 'dealer.discounts', excludeRoles: ['sales_executive', 'finance_manager'] },
          { id: 'shade-batch-registry', title: 'Shade & Batch Registry', icon: Layers, path: '/masters/shade-batch-registry', permission: 'stock.view', excludeRoles: ['sales_executive'] },
        ],
      },
      {
        id: 'masters-parties',
        title: 'Customer',
        // A Sales Executive only gets Customer Master (and Employee Targets) here.
        roleTitles: { sales_executive: 'Customer', finance_manager: 'Customer' },
        icon: Users,
        hasSubmenu: true,
        items: [
          { id: 'dealer-master', title: 'Dealer Master', icon: Users, path: '/masters/dealers', permission: 'dealer.master', excludeRoles: ['sales_executive', 'finance_manager'] },
          { id: 'dealer-type', title: 'Dealer Type', icon: Users, path: '/masters/dealer-type', permission: 'dealer.type', excludeRoles: ['sales_executive', 'finance_manager'] },
          { id: 'dealer-category', title: 'Dealer Category', icon: Users, path: '/masters/dealer-category', permission: 'dealer.category', excludeRoles: ['sales_executive', 'finance_manager'] },
          { id: 'customer-master', title: 'Customer Master', icon: Users, path: '/masters/customers', permissions: ['customer.master', 'customer.view'], roleGrants: { finance_manager: 'customer.view' }, excludeRoles: ['sales_executive'] },
          { id: 'supplier-master', title: 'Supplier Master', icon: Building2, path: '/masters/suppliers', permission: 'supplier.master', excludeRoles: ['sales_executive'] },
        ],
      },
      {
        id: 'masters-company',
        title: 'Company & Locations',
        icon: Landmark,
        hasSubmenu: true,
        // No group-level exclude: Finance & Accounts sees Vehicle Master from this group,
        // so each page carries its own role limits (Sales Executive sees none of them).
        items: [
          { id: 'company-master', title: 'Company Master', icon: Briefcase, path: '/masters/company-master', permission: 'company.master', excludeRoles: ['sales_executive', 'finance_manager'] },
          { id: 'branch-master', title: 'Branch Master', icon: Building2, path: '/masters/branch-master', permission: 'branch.master', excludeRoles: ['sales_executive', 'finance_manager'] },
          { id: 'warehouse-master', title: 'Warehouse Master', icon: Warehouse, path: '/masters/warehouse-master', permission: 'warehouse.master', excludeRoles: ['sales_executive', 'finance_manager'] },
          { id: 'region-master', title: 'Region Master', icon: MapPinCheck, path: '/masters/regions', permission: 'region.master', excludeRoles: ['sales_executive', 'finance_manager'] },
          { id: 'route-master', title: 'Route Master', icon: MapPin, path: '/masters/routes', permission: 'route.master', excludeRoles: ['sales_executive', 'finance_manager'] },
          { id: 'vehicle-master', title: 'Vehicle Master', icon: Truck, path: '/masters/vehicles', permissions: ['vehicle.master', 'vehicle.view'], roleGrants: { finance_manager: 'vehicle.view' }, excludeRoles: ['sales_executive'] },
        ],
      },
    ],
  },

  // ───────────────────── Sales & CRM ─────────────────────
  crm: {
    id: 'crm',
    title: 'CRM & Leads',
    icon: Users2,
    hasSubmenu: true,
    group: 'Sales',
    modulePermissions: ['lead.view', 'lead.followup', 'lead.app', 'lead.create'],
    items: [
      {
        id: 'add-lead',
        title: 'Add Lead',
        icon: Target,
        path: '/crm/add-lead',
        permission: 'lead.create',
        excludeRoles: ['sales_executive', 'finance_manager'],
        // People with Lead Management add leads there; this is for add-only staff.
        hideWithPermission: 'lead.view',
      },
      { id: 'my-leads', title: 'My Leads', icon: Smartphone, path: '/se-app/leads', permission: 'lead.app', excludeRoles: ['finance_manager'] },
      { id: 'lead-management', title: 'Lead Management', icon: Target, path: '/crm/lead-management', permission: 'lead.view', excludeRoles: ['finance_manager'] },
      // Enquiries a sales executive sent to accounts, with accounts' reply.
      { id: 'my-enquiries', title: 'My Enquiries', icon: FileText, path: '/sales/my-enquiries', permissions: ['product.enquiry.create', 'quotation.management'], excludeRoles: ['finance_manager', 'owner', 'super_admin'] },
      { id: 'followup-manager', title: 'Follow-Up Manager', icon: Calendar, path: '/crm/followup-manager', permission: 'lead.followup', excludeRoles: ['sales_executive', 'finance_manager'] },
      { id: 'customer-360', title: 'Customer 360', icon: Users, path: '/crm/customer-360', permission: 'lead.view' },
    ],
  },
  salesPurchase: {
    id: 'sales-purchase',
    // Sales only, in the order the work happens: Quotation -> Sales Order -> Invoice -> Payment,
    // then returns. Purchase pages are in their own "Purchase" module below.
    // (The id stays 'sales-purchase' so role limits and saved permissions keep working.)
    title: 'Sales',
    icon: ShoppingCart,
    hasSubmenu: true,
    group: 'Sales',
    modulePermissions: ['sales.order.dashboard', 'sales.order.create', 'sales.order.approve', 'quotation.management', 'dealer.discounts', 'invoice', 'payment', 'credit.note'],
    items: [
      { id: 'quotation-manager', title: 'Quotations', icon: FileText, path: '/sales-purchase/quotation-manager', permission: 'quotation.management', excludeRoles: ['finance_manager'] },
      { id: 'sales-order-dashboard', title: 'Sales Orders', icon: BarChart, path: '/sales-purchase/sales-order-dashboard', permission: 'sales.order.dashboard', excludeRoles: ['finance_manager'] },
      { id: 'dealer-invoice', title: 'Invoices', icon: Receipt, path: '/sales-purchase/invoices', permission: 'invoice', excludeRoles: ['sales_executive'] },
      { id: 'dealer-payments', title: 'Customer Payments', icon: CreditCard, path: '/sales-purchase/dealer-payments', permission: 'payment', excludeRoles: ['sales_executive'] },
      { id: 'credit-note', title: 'Credit Note / Sales Return', icon: FileText, path: '/sales-purchase/credit-note', permission: 'credit.note', excludeRoles: ['sales_executive'] },
      { id: 'website-orders', title: 'Website Orders', icon: Globe, path: '/sales-purchase/website-orders', permission: 'sales.order.dashboard', excludeRoles: ['sales_executive', 'finance_manager'] },
      { id: 'discount-mapping', title: 'Discount Mapping', icon: Percent, path: '/sales-purchase/discount-mapping', permission: 'dealer.discounts', excludeRoles: ['sales_executive', 'finance_manager'] },
    ],
  },

  // Buying stock from suppliers: requisition -> supplier quotation -> PO -> GRN -> supplier bill & payment.
  purchase: {
    id: 'purchase',
    title: 'Purchase',
    icon: ClipboardList,
    hasSubmenu: true,
    group: 'Sales',
    excludeRoles: ['sales_executive'],
    modulePermissions: ['po.management', 'po.approve', 'grn.entry', 'invoice', 'payment', 'debit.note'],
    items: [
      { id: 'purchase-requisition', title: 'Purchase Requisition', icon: ClipboardList, path: '/sales-purchase/purchase-requisition', permissions: ['po.management', 'po.approve'] },
      { id: 'supplier-quotations', title: 'Supplier Quotations', icon: FileCheck, path: '/sales-purchase/supplier-quotations', permissions: ['po.management', 'po.approve'] },
      { id: 'po-management', title: 'Purchase Orders', icon: FileText, path: '/sales-purchase/po-management', permissions: ['po.management', 'po.approve'] },
      { id: 'grn-entry', title: 'GRN Entry', icon: PackageCheck, path: '/sales-purchase/grn-entry', permission: 'grn.entry' },
      { id: 'supplier-invoice', title: 'Supplier Invoice', icon: ReceiptIcon, path: '/sales-purchase/supplier-invoice', permission: 'invoice' },
      { id: 'supplier-payments', title: 'Supplier Payments', icon: CreditCard, path: '/sales-purchase/supplier-payments', permission: 'payment' },
      { id: 'purchase-return', title: 'Purchase Returns / Debit Notes', icon: RefreshCw, path: '/sales-purchase/purchase-return', permission: 'debit.note' },
    ],
  },

  // ───────────────────── Operations ─────────────────────
  inventory: {
    id: 'inventory',
    title: 'Inventory',
    icon: Warehouse,
    hasSubmenu: true,
    group: 'Operations',
    modulePermissions: ['stock.view', 'stock.transfer', 'stock.adjustment', 'stock.audit.view', 'stock.audit.create', 'product.master', 'products.create', 'products.update', 'products.delete'],
    items: [
      { id: 'stock', title: 'Stock Dashboard', icon: FolderSync, path: '/inventory/stock', permission: 'stock.view' },
      { id: 'stock-alerts', title: 'Stock Alerts', icon: Activity, path: '/inventory/stock-alerts', permission: 'stock.view' },
      { id: 'stock-transfer', title: 'Stock Transfer', icon: RefreshCw, path: '/inventory/stock-transfers', permission: 'stock.transfer', excludeRoles: ['finance_manager'] },
      {
        id: 'stock-adjustment',
        title: 'Stock Adjustment',
        icon: RefreshCw,
        path: '/inventory/stock-adjustment',
        excludeRoles: ['finance_manager'],
        permissions: ['stock.adjustment.create', 'stock.adjustment.submit', 'stock.adjustment.approve', 'stock.adjustment.reverse', 'stock.adjustment'],
      },
      {
        id: 'physical-audit',
        title: 'Physical Audit',
        icon: CheckCircle,
        path: '/inventory/physical-audit',
        // stock.audit.view is the read-only grant (Finance & Accounts); the page hides every action
        // button the user lacks the matching stock.audit.* permission for.
        permissions: ['stock.audit.view', 'stock.audit.create', 'stock.audit.count', 'stock.audit.submit', 'stock.audit.approve', 'stock.audit.reverse'],
        roleGrants: { finance_manager: 'stock.audit.view' },
      },
      { id: 'sample-management', title: 'Sample Management', icon: Package, path: '/inventory/samples', permission: 'stock.view' },
      { id: 'barcode-labels', title: 'Barcode & Labels', icon: Printer, path: '/inventory/barcode-labels', permission: 'stock.view' },
      {
        id: 'sticker-print',
        title: 'Sticker Print',
        icon: Printer,
        path: '/sticker-print',
        // Same gate as the Product page. Printing itself also needs products.update or
        // grn.entry; the page hides the print buttons otherwise and the API refuses them.
        permissions: ['product.master', 'products.create', 'products.update', 'products.delete'],
        roleGrants: { finance_manager: 'products.create' },
      },
    ],
  },
  warehouse: {
    id: 'warehouse',
    title: 'Warehouse & Delivery',
    icon: Truck,
    hasSubmenu: true,
    group: 'Operations',
    modulePermissions: ['picking.management', 'sorting.management', 'dispatch.management', 'picking.view', 'sorting.view', 'dispatch.view', 'delivery.view', 'delivery.tracking'],
    // Finance & Accounts sees every page here read-only: each page lists its action permission
    // plus a *.view one, and roleGrants gives that role only the *.view permission.
    items: [
      {
        id: 'warehouse-group',
        title: 'Warehouse',
        icon: PackageCheck,
        hasSubmenu: true,
        items: [
          { id: 'picking-list', title: 'Picking List', icon: ClipboardList, path: '/warehouse/picking-list', permissions: ['picking.management', 'picking.view'], roleGrants: { finance_manager: 'picking.view' } },
          { id: 'sorting-list', title: 'Sorting List', icon: ClipboardList, path: '/warehouse/sorting-list', permissions: ['sorting.management', 'sorting.view'], roleGrants: { finance_manager: 'sorting.view' } },
          { id: 'loading-verification', title: 'Loading Verification', icon: CheckCircle, path: '/warehouse/loading-verification', permissions: ['dispatch.management', 'dispatch.view'], roleGrants: { finance_manager: 'dispatch.view' } },
        ],
      },
      {
        id: 'dispatch-group',
        title: 'Dispatch & Delivery',
        icon: Truck,
        hasSubmenu: true,
        items: [
          { id: 'dispatch-planning', title: 'Dispatch Planning', icon: Truck, path: '/warehouse/dispatch-planning', permissions: ['dispatch.management', 'dispatch.view'], roleGrants: { finance_manager: 'dispatch.view' } },
          { id: 'delivery-assignment', title: 'Delivery Assignment', icon: CheckCircle, path: '/dispatch/delivery-assignment', permissions: ['dispatch.management', 'dispatch.view'], roleGrants: { finance_manager: 'dispatch.view' } },
          { id: 'delivery-monitoring', title: 'Delivery Tracking', icon: Activity, path: '/warehouse/delivery-tracking', permissions: ['delivery.view', 'delivery.tracking'], roleGrants: { finance_manager: 'delivery.view' } },
          { id: 'delivery-history', title: 'Delivery History', icon: History, path: '/dispatch/delivery-history', permissions: ['dispatch.management', 'dispatch.view'], roleGrants: { finance_manager: 'dispatch.view' } },
        ],
      },
    ],
  },
  complaints: {
    id: 'complaints',
    title: 'Complaints & Returns',
    icon: MessageCircle,
    hasSubmenu: true,
    group: 'Operations',
    modulePermissions: ['complaint.management', 'warehouse.verification', 'finance.management'],
    items: [
      { id: 'complaint-dashboard', title: 'Complaint Dashboard', icon: Activity, path: '/complaints/dashboard', permission: 'complaint.management' },
      { id: 'return-request', title: 'Return Requests', icon: RefreshCw, path: '/complaints/return-request', permission: 'complaint.management', excludeRoles: ['sales_executive'] },
      { id: 'warehouse-complaint-verification', title: 'Warehouse Verification', icon: FileCheck, path: '/complaints/warehouse-queue', permission: 'warehouse.verification', excludeRoles: ['sales_executive', 'finance_manager'] },
      { id: 'finance-complaint-review', title: 'Finance Review', icon: CheckCircle, path: '/complaints/finance-queue', permission: 'finance.management', excludeRoles: ['sales_executive'] },
    ],
  },

  // ───────────────────── Finance ─────────────────────
  finance: {
    id: 'finance',
    title: 'Finance & Accounts',
    icon: FileText,
    hasSubmenu: true,
    group: 'Finance',
    modulePermissions: ['finance.management', 'receipt.entry', 'cash.handover', 'dealer.ledger', 'supplier.ledger', 'cheque.view', 'reconciliation', 'expense.category', 'wallet.manage', 'product.enquiry.manage'],
    items: [
      {
        id: 'finance-books',
        title: 'Books & Vouchers',
        icon: BookMarked,
        hasSubmenu: true,
        items: [
          // receipt.entry first: ticking this page in the access picker grants only the narrow
          // receipt flow (sales executives), never full finance.management.
          { id: 'voucher-entry', title: 'Voucher Entry', icon: Receipt, path: '/finance/voucher-entry', permissions: ['receipt.entry', 'finance.management'] },
          // Sales executives reach Cash Handover as a tab inside Voucher Entry instead.
          { id: 'cash-handover', title: 'Cash Handover', icon: Wallet, path: '/finance/cash-handover', permissions: ['cash.handover', 'finance.management'], excludeRoles: ['sales_executive'] },
          { id: 'product-enquiries', title: 'Product Enquiries', icon: FileText, path: '/finance/product-enquiries', permissions: ['product.enquiry.manage', 'finance.management'], excludeRoles: ['sales_executive'] },
          { id: 'account-master', title: 'Account Master', icon: BookMarked, path: '/finance/account-master', permission: 'finance.management', excludeRoles: ['sales_executive', 'finance_manager'] },
          { id: 'dealer-ledger', title: 'Dealer Ledger', icon: Users2, path: '/finance/dealer-ledger', permission: 'dealer.ledger', excludeRoles: ['sales_executive'] },
          { id: 'supplier-ledger', title: 'Supplier Ledger', icon: Briefcase, path: '/finance/supplier-ledger', permission: 'supplier.ledger', excludeRoles: ['sales_executive'] },
          { id: 'expense-management', title: 'Expense Management', icon: Receipt, path: '/finance/expense-management', permission: 'finance.management', excludeRoles: ['sales_executive', 'finance_manager'] },
        ],
      },
      {
        id: 'finance-banking',
        title: 'Banking',
        icon: Building2,
        hasSubmenu: true,
        excludeRoles: ['sales_executive'],
        items: [
          { id: 'bank-account-master', title: 'Bank Account Master', icon: Building2, path: '/finance/bank-account-master', permission: 'finance.management', excludeRoles: ['finance_manager'] },
          { id: 'cash-bank-book', title: 'Cash/Bank Book', icon: Wallet, path: '/finance/cash-bank-book', permission: 'finance.management' },
          { id: 'cheque-management', title: 'Cheque Management', icon: FileCheck, path: '/finance/cheque-management', permission: 'cheque.view' },
          { id: 'auto-reconciliation', title: 'Bank Reconciliation', icon: RefreshCw, path: '/finance/bank-reconciliation', permission: 'reconciliation', excludeRoles: ['finance_manager'] },
        ],
      },
      {
        id: 'finance-money',
        title: 'Expenses & Wallets',
        icon: Wallet,
        hasSubmenu: true,
        excludeRoles: ['sales_executive'],
        items: [
          { id: 'expense-category', title: 'Expense Category', icon: Wallet, path: '/masters/expense-category', permission: 'expense.category', excludeRoles: ['finance_manager'] },
          { id: 'bdm-cash-wallet', title: 'BDM Cash Wallets', icon: Wallet, path: '/masters/wallets', permission: 'wallet.manage' },
        ],
      },
      { id: 'credit-days-monitor', title: 'Credit Days Monitor', icon: Calendar, path: '/finance/credit-days-monitor', permission: 'finance.management', excludeRoles: ['sales_executive', 'finance_manager'] },
    ],
  },
  supplierIncentive: {
    id: 'supplier-incentive',
    title: 'Supplier Incentive',
    icon: Gift,
    hasSubmenu: true,
    group: 'Finance',
    modulePermissions: ['scheme.entry', 'scheme.analysis', 'claim.submission', 'incentive.reconciliation'],
    items: [
      { id: 'scheme-entry', title: 'Scheme Entry', icon: FileText, path: '/sales-purchase/supplier-schemes', permission: 'scheme.entry' },
      { id: 'scheme-analysis', title: 'Scheme Analysis', icon: BarChart2, path: '/supplier-incentive/scheme-analysis', permission: 'scheme.analysis' },
      { id: 'claim-submission', title: 'Claim Submission', icon: ClipboardList, path: '/supplier-incentive/claim-submission', permission: 'claim.submission' },
      { id: 'incentive-reconciliation', title: 'Reconciliation', icon: RefreshCw, path: '/supplier-incentive/reconciliation', permission: 'incentive.reconciliation' },
    ],
  },

  // ───────────────────── People ─────────────────────
  myAccount: {
    id: 'my-account',
    title: 'My Profile',
    icon: CircleUserRound,
    hasSubmenu: true,
    group: 'People',
    modulePermissions: ['self.service', 'dealer.employee.targets.view', 'dealer.master'],
    items: [
      { id: 'my-profile', title: 'My Profile', icon: Users, path: '/me/profile', permission: 'self.service' },
      { id: 'my-attendance', title: 'My Attendance', icon: Calendar, path: '/me/attendance', permission: 'self.service' },
      { id: 'my-salary', title: 'My Salary', icon: Wallet, path: '/me/salary', permission: 'self.service' },
      {
        // Targets dealers have set for their own app employees. Same gate as the
        // API: the dedicated view permission, or dealer.master for anyone who can
        // already open a dealer and see its staff.
        id: 'dealer-employee-targets',
        title: 'Employee Targets',
        icon: Target,
        path: '/masters/dealer-employee-targets',
        permissions: ['dealer.employee.targets.view', 'dealer.master'],
        excludeRoles: ['finance_manager'],
      },
    ],
  },
  // Customer reviews recorded by sales executives (earnings). Listed in the Sales group.
  customerReviews: {
    id: 'customer-reviews',
    title: 'Customer Reviews',
    icon: Star,
    hasSubmenu: true,
    group: 'Sales',
    modulePermissions: ['review.entry', 'review.view.all'],
    items: [
      // Anyone holding review.entry can take reviews and earns for them, whatever the role.
      { id: 'take-review', title: 'Take Review', icon: Star, path: '/reviews/take', permission: 'review.entry' },
      { id: 'all-reviews', title: 'All Reviews', icon: ClipboardList, path: '/reviews/all', permission: 'review.view.all', excludeRoles: ['sales_executive'] },
    ],
  },
  hrms: {
    id: 'hrms',
    title: 'HR & Payroll',
    icon: UserCog,
    hasSubmenu: true,
    group: 'People',
    modulePermissions: ['hrms.management', 'employee.registration', 'attendance.master', 'salary.management', 'job.opening.manage', 'candidate.manage', 'hr.template.manage', 'performance.appraisal', 'employee.exit'],
    items: [
      {
        id: 'hr-employees',
        title: 'Employees',
        icon: Users,
        hasSubmenu: true,
        items: [
          { id: 'employee-registration', title: 'Employee Registration', icon: ClipboardList, path: '/hrms/employee-registration', permission: 'employee.registration' },
          { id: 'document-templates', title: 'HR Document Templates', icon: FileSignature, path: '/hrms/document-templates', permission: 'hr.template.manage' },
          { id: 'performance-appraisal', title: 'Performance Appraisal', icon: TrendingUp, path: '/hrms/performance', permission: 'performance.appraisal' },
          { id: 'employee-exit', title: 'Employee Exit & F&F', icon: LogOut, path: '/hrms/employee-exit', permission: 'employee.exit' },
        ],
      },
      {
        id: 'hr-recruitment',
        title: 'Recruitment',
        icon: UserPlus,
        hasSubmenu: true,
        items: [
          { id: 'job-openings', title: 'Job Openings', icon: Briefcase, path: '/hrms/job-openings', permission: 'job.opening.manage' },
          { id: 'candidate-pipeline', title: 'Candidates', icon: UserPlus, path: '/hrms/candidate-pipeline', permission: 'candidate.manage' },
        ],
      },
      {
        id: 'hr-attendance',
        title: 'Attendance & Leave',
        icon: Calendar,
        hasSubmenu: true,
        items: [
          { id: 'attendance-master', title: 'Attendance Master', icon: Calendar, path: '/hrms/attendance-master', permission: 'attendance.master' },
          { id: 'geo-attendance', title: 'Geo Attendance', icon: MapPinCheck, path: '/hrms/geo-attendance', permission: 'attendance.master' },
          { id: 'shift-management', title: 'Shift Management', icon: Clock, path: '/hrms/shift-management', permission: 'attendance.master' },
          { id: 'leave-management', title: 'Leave Management', icon: Calendar, path: '/hrms/leave-management', permission: 'attendance.master' },
          { id: 'overtime-calculation', title: 'Overtime Calculation', icon: Clock, path: '/hrms/overtime-calculation', permission: 'attendance.master' },
          { id: 'daily-wage-workers', title: 'Daily Wage Workers', icon: Users, path: '/hrms/daily-wage-workers', permission: 'attendance.master' },
        ],
      },
      {
        id: 'hr-payroll',
        title: 'Payroll',
        icon: DollarSign,
        hasSubmenu: true,
        items: [
          { id: 'salary-processing', title: 'Salary Processing', icon: DollarSign, path: '/hrms/salary-processing', permission: 'salary.management' },
          { id: 'generate-salary-slip', title: 'Salary Slips', icon: Receipt, path: '/hrms/generate-salary-slip', permission: 'salary.management' },
          { id: 'loans-advances', title: 'Loans & Advances', icon: Wallet, path: '/hrms/loans-advances', permission: 'salary.management' },
        ],
      },
      { id: 'hrms-settings', title: 'HR Settings', icon: Settings, path: '/hrms/settings', permission: 'hrms.management' },
    ],
  },
  assets: {
    id: 'assets',
    title: 'Assets',
    icon: Briefcase,
    hasSubmenu: true,
    group: 'People',
    modulePermissions: ['asset.management'],
    items: [
      { id: 'asset-master', title: 'Asset Master', icon: Briefcase, path: '/assets/master', permission: 'asset.management' },
      { id: 'asset-assignment', title: 'Asset Assignment', icon: Users, path: '/assets/assignment', permission: 'asset.management' },
      { id: 'asset-employee-history', title: 'Employee Asset History', icon: History, path: '/assets/employee-history', permission: 'asset.management' },
      { id: 'asset-maintenance', title: 'Maintenance', icon: Wrench, path: '/assets/maintenance', permission: 'asset.management' },
    ],
  },

  // ───────────────────── Reports & Logs ─────────────────────
  reports: {
    id: 'reports',
    title: 'Reports & Analytics',
    icon: BarChart2,
    hasSubmenu: true,
    group: 'Reports',
    modulePermissions: ['reports.sales', 'reports.purchase', 'reports.inventory', 'reports.finance', 'reports.profit', 'reports.gst', 'reports.hr'],
    items: [
      {
        id: 'reports-sales',
        title: 'Sales',
        icon: TrendingUp,
        hasSubmenu: true,
        excludeRoles: ['finance_manager'],
        items: [
          { id: 'sales-reports', title: 'Sales Reports', icon: TrendingUp, path: '/reports/sales-reports', permission: 'reports.sales' },
          { id: 'dealer-performance', title: 'Dealer Performance', icon: LineChart, path: '/reports/dealer-performance', permission: 'reports.sales' },
          { id: 'se-performance', title: 'Market Executive Performance', icon: Target, path: '/reports/se-performance', permission: 'reports.sales' },
          { id: 'branch-performance', title: 'Branch Performance', icon: Building2, path: '/reports/branch-performance', permission: 'reports.sales' },
        ],
      },
      {
        id: 'reports-purchase-stock',
        title: 'Purchase & Stock',
        icon: Warehouse,
        hasSubmenu: true,
        items: [
          { id: 'purchase-reports', title: 'Purchase Reports', icon: BarChart, path: '/reports/purchase-reports', permission: 'reports.purchase' },
          { id: 'supplier-performance', title: 'Supplier Performance', icon: Building2, path: '/reports/supplier-performance', permission: 'reports.purchase', excludeRoles: ['finance_manager'] },
          { id: 'inventory-reports', title: 'Inventory Reports', icon: Warehouse, path: '/reports/inventory-reports', permission: 'reports.inventory' },
          { id: 'warehouse-performance', title: 'Warehouse Performance', icon: Warehouse, path: '/reports/warehouse-performance', permission: 'reports.inventory', excludeRoles: ['finance_manager'] },
        ],
      },
      {
        id: 'reports-profit',
        title: 'Profit Analysis',
        icon: PieChart,
        hasSubmenu: true,
        excludeRoles: ['finance_manager'],
        items: [
          { id: 'bill-wise-profit', title: 'Bill-wise Profit', icon: FileText, path: '/reports/advanced', permission: 'reports.profit' },
          { id: 'category-margin', title: 'Category Margin', icon: BarChart2, path: '/reports/profit-analysis/category-margin', permission: 'reports.profit' },
          { id: 'deviation-report', title: 'Deviation Report', icon: TrendingDown, path: '/reports/profit-analysis/deviation-report', permission: 'reports.profit' },
        ],
      },
      {
        id: 'reports-accounts',
        title: 'Accounts & Collections',
        icon: Wallet,
        hasSubmenu: true,
        items: [
          { id: 'profit-loss', title: 'Profit & Loss', icon: FileText, path: '/reports/profit-loss', permission: 'reports.finance', excludeRoles: ['finance_manager'] },
          { id: 'balance-sheet', title: 'Balance Sheet', icon: FileText, path: '/reports/balance-sheet', permission: 'reports.finance', excludeRoles: ['finance_manager'] },
          { id: 'trial-balance', title: 'Trial Balance', icon: FileText, path: '/reports/trial-balance', permission: 'reports.finance', excludeRoles: ['finance_manager'] },
          { id: 'cash-flow', title: 'Cash Flow', icon: Wallet, path: '/reports/cash-flow', permission: 'reports.finance', excludeRoles: ['finance_manager'] },
          { id: 'collection-report', title: 'Collection Report', icon: Wallet, path: '/reports/collection-report', permission: 'reports.finance' },
          { id: 'outstanding-report', title: 'Outstanding Report', icon: DollarSign, path: '/reports/outstanding-report', permission: 'reports.finance' },
          { id: 'aging-report', title: 'Aging Report', icon: Clock, path: '/reports/aging-report', permission: 'reports.finance', excludeRoles: ['finance_manager'] },
          { id: 'expense-report', title: 'Expense Report', icon: Receipt, path: '/reports/expense-report', permission: 'reports.finance', excludeRoles: ['finance_manager'] },
        ],
      },
      { id: 'gst-reports', title: 'GST Reports', icon: FileText, path: '/reports/gst-reports', permission: 'reports.gst', excludeRoles: ['finance_manager'] },
      { id: 'hr-reports', title: 'HR Reports', icon: Users, path: '/reports/hr-reports', permission: 'reports.hr', excludeRoles: ['finance_manager'] },
    ],
  },
  // Kept separate from Reports & Analytics on purpose: reports answer business
  // questions, logs answer "who changed what, when".
  auditLogs: {
    id: 'audit-logs',
    title: 'Audit & Activity Logs',
    icon: History,
    hasSubmenu: true,
    group: 'Reports',
    modulePermissions: ['audit.trail', 'activity.logs', 'download.logs'],
    items: [
      { id: 'audit-trail', title: 'Audit Trail', icon: FileText, path: '/reports/audit-trail', permission: 'audit.trail' },
      { id: 'activity-logs', title: 'Activity Logs', icon: Activity, path: '/reports/activity-logs', permission: 'activity.logs' },
      { id: 'login-history', title: 'Login History', icon: Clock, path: '/reports/login-history', permission: 'audit.trail' },
      { id: 'user-activity', title: 'User Activity', icon: Users, path: '/reports/user-activity', permission: 'audit.trail' },
      { id: 'data-modification', title: 'Data Modification History', icon: RefreshCw, path: '/reports/data-modification', permission: 'audit.trail' },
      { id: 'approval-history', title: 'Approval History', icon: CheckCircle, path: '/reports/approval-history', permission: 'audit.trail' },
      { id: 'download-logs', title: 'Download Logs', icon: Download, path: '/reports/download-logs', permission: 'download.logs' },
    ],
  },

  // ───────────────────── Apps ─────────────────────
  dealerApp: {
    id: 'dealer-app',
    title: 'Dealer App',
    icon: Smartphone,
    hasSubmenu: true,
    group: 'Apps',
    modulePermissions: ['support.chat', 'dealer.order_request.review', 'scheme.analysis'],
    items: [
      { id: 'dealer-support-chat', title: 'Support Chat', icon: MessageCircle, path: '/dealer-app/support-chat', permission: 'support.chat' },
      { id: 'dealer-order-requests', title: 'Dealer Order Requests', icon: ClipboardList, path: '/dealer-app/order-requests', permission: 'dealer.order_request.review' },
      { id: 'dealer-scheme-setup', title: 'Scheme Setup', icon: Gift, path: '/dealer-app/scheme-setup', permission: 'scheme.analysis' },
      { id: 'dealer-points-tracker', title: 'Points Tracker', icon: Target, path: '/dealer-app/points-tracker', permission: 'scheme.analysis' },
    ],
  },
  salesExecutive: {
    id: 'sales-executive-app',
    title: 'Market Executive App',
    icon: Users2,
    hasSubmenu: true,
    group: 'Apps',
    modulePermissions: ['sales.executive.app', 'se.attendance.view', 'dealer.assignment.manage', 'se.management'],
    items: [
      {
        // The executive's own mobile-first web app.
        id: 'se-field-app',
        title: 'My Field App',
        icon: MapPin,
        path: '/field',
        permission: 'sales.executive.app',
        roles: ['sales_executive'],
      },
      {
        id: 'se-management',
        title: 'Market Executive Management',
        icon: Users2,
        path: '/se-app/management',
        permissions: ['se.management', 'se.attendance.view', 'sales.executive.app'],
        excludeRoles: ['sales_executive'],
      },
      {
        id: 'se-team',
        title: 'Team Activity',
        icon: MapPinCheck,
        hasSubmenu: true,
        items: [
          { id: 'se-attendance', title: 'Attendance', icon: CheckCircle, path: '/se-app/attendance', permission: 'se.attendance.view' },
          { id: 'se-dealer-visits', title: 'Dealer Visits', icon: MapPinCheck, path: '/se-app/dealer-visits', permission: 'se.attendance.view' },
          {
            id: 'se-live-tracking',
            title: 'Live Tracking',
            icon: MapPin,
            path: '/se-app/live-tracking',
            permissions: ['se.management', 'se.attendance.view', 'sales.executive.app'],
            excludeRoles: ['sales_executive'],
          },
        ],
      },
      {
        id: 'se-planning',
        title: 'Planning & Targets',
        icon: Target,
        hasSubmenu: true,
        items: [
          { id: 'se-dealer-assignment', title: 'Dealer Assignment', icon: Users2, path: '/se-app/dealer-assignment', permission: 'dealer.assignment.manage' },
          { id: 'se-route-plan', title: 'Route Plan', icon: MapPin, path: '/se-app/route-plan', permission: 'se.route.plan' },
          {
            id: 'se-targets',
            title: 'Targets',
            icon: Target,
            path: '/se-app/targets',
            // Matches the /targets API guard. se.targets.view is the executive's own
            // read on the mobile app, not permission to author targets for others.
            permission: 'incentive.rules.view',
          },
          { id: 'se-dealer-insights', title: 'Dealer Insights', icon: TrendingUp, path: '/se-app/dealer-insights', permission: 'se.dealer.insights' },
        ],
      },
      {
        id: 'se-money',
        title: 'Collections & Expenses',
        icon: Wallet,
        hasSubmenu: true,
        items: [
          { id: 'se-collections', title: 'Collections', icon: Wallet, path: '/se-app/collections', permission: 'se.collections.view' },
          { id: 'se-expenses', title: 'Expenses', icon: Receipt, path: '/se-app/expenses', permission: 'sales.executive.app' },
        ],
      },
    ],
  },
  deliveryExecutive: {
    id: 'delivery-executive-app',
    title: 'Delivery Executive App',
    icon: Truck,
    hasSubmenu: true,
    group: 'Apps',
    modulePermissions: ['delivery.executive.app', 'de.assignment.manage'],
    items: [
      { id: 'de-assignment', title: 'Assignment', icon: CheckCircle, path: '/de-app/assignment', permission: 'de.assignment.manage' },
      { id: 'de-monitoring', title: 'Monitoring', icon: Activity, path: '/de-app/monitoring', permission: 'de.monitoring.view' },
      { id: 'de-my-deliveries', title: 'My Deliveries', icon: Truck, path: '/de-app/my-deliveries', permission: 'de.deliveries.view' },
      { id: 'de-route-plan', title: 'Route Plan', icon: MapPinCheck, path: '/de-app/route-plan', permission: 'de.route.view' },
      { id: 'de-collections', title: 'Collections', icon: Wallet, path: '/de-app/collections', permission: 'de.collections.view' },
      { id: 'de-history', title: 'History', icon: History, path: '/de-app/history', permission: 'de.history.view' },
    ],
  },

  // ───────────────────── Admin ─────────────────────
  webManagement: {
    id: 'web-management',
    title: 'Website',
    icon: Globe,
    hasSubmenu: true,
    group: 'Admin',
    modulePermissions: ['webmanagement.manage'],
    items: [
      {
        id: 'web-homepage',
        title: 'Site & Homepage',
        icon: Store,
        hasSubmenu: true,
        items: [
          { id: 'web-site-settings', title: 'Site Settings', icon: Settings, path: '/web-management/site-settings', permission: 'webmanagement.manage' },
          { id: 'web-marquee', title: 'Top Bar (Scrolling)', icon: Megaphone, path: '/web-management/top-bar', permission: 'webmanagement.manage' },
          { id: 'web-banners', title: 'Home Banners', icon: Image, path: '/web-management/banners', permission: 'webmanagement.manage' },
          { id: 'web-categories', title: 'Category Management', icon: Archive, path: '/web-management/categories', permission: 'webmanagement.manage' },
        ],
      },
      {
        id: 'web-shop-by',
        title: 'Shop By',
        icon: Package,
        hasSubmenu: true,
        items: [
          { id: 'web-tile-rooms', title: 'Room', icon: Building2, path: '/web-management/tile-rooms', permission: 'webmanagement.manage' },
          { id: 'web-tile-types', title: 'Tile Type', icon: Package, path: '/web-management/tile-types', permission: 'webmanagement.manage' },
          { id: 'web-tile-sizes', title: 'Size', icon: Tag, path: '/web-management/tile-sizes', permission: 'webmanagement.manage' },
        ],
      },
      {
        id: 'web-reviews',
        title: 'Customer Reviews',
        icon: MessageCircle,
        hasSubmenu: true,
        items: [
          { id: 'web-testimonials', title: 'Written Reviews', icon: MessageCircle, path: '/web-management/testimonials', permission: 'webmanagement.manage' },
          { id: 'web-video-testimonials', title: 'Video Reviews', icon: Image, path: '/web-management/video-testimonials', permission: 'webmanagement.manage' },
        ],
      },
      {
        id: 'web-delivery',
        title: 'Delivery Areas',
        icon: MapPin,
        hasSubmenu: true,
        items: [
          { id: 'web-pincodes', title: 'Delivery Pincodes', icon: MapPin, path: '/web-management/pincodes', permission: 'webmanagement.manage' },
          { id: 'web-pincode-requests', title: 'Pincode Requests', icon: MessageCircle, path: '/web-management/pincode-requests', permission: 'webmanagement.manage' },
        ],
      },
    ],
  },
  userAccess: {
    id: 'user-access',
    title: 'Users & Access',
    icon: Users,
    hasSubmenu: true,
    group: 'Admin',
    modulePermissions: ['users.manage', 'access.policy.manage'],
    items: [
      { id: 'user-management', title: 'Users', icon: Users, path: '/system/users', permission: 'users.manage' },
      { id: 'pending-signups', title: 'Pending Sign-ups', icon: UserPlus, path: '/system/pending-signups', permission: 'users.manage' },
      { id: 'roles-permissions', title: 'Roles & Permissions', icon: ShieldCheck, path: '/system/roles', permission: 'users.manage' },
      {
        id: 'access-policies',
        title: 'Access Policies',
        icon: Clock,
        path: '/system/access-policies',
        permission: 'access.policy.manage',
        roles: ['super_admin', 'owner'],
      },
    ],
  },
  systemSettings: {
    id: 'system-settings',
    title: 'System Settings',
    icon: Settings,
    hasSubmenu: true,
    group: 'Admin',
    modulePermissions: ['system.management', 'users.manage', 'notification.inbox', 'notification.manage', 'dealer.app.manage'],
    items: [
      { id: 'notification-inbox', title: 'Notifications', icon: MessageCircle, path: '/notifications', permission: 'notification.inbox' },
      {
        id: 'notification-templates',
        title: 'Notification Templates',
        icon: FileText,
        path: '/system/notification-templates',
        permission: 'notification.manage',
        roles: ['super_admin', 'owner'],
      },
      {
        id: 'notification-settings',
        title: 'Notification Controls',
        icon: Settings,
        path: '/system/notification-settings',
        permission: 'notification.manage',
        roles: ['super_admin', 'owner'],
      },
      { id: 'dealer-app-access', title: 'Dealer App Access', icon: Smartphone, path: '/system/dealer-app-access', permission: 'dealer.app.manage' },
      { id: 'store-locations', title: 'Store Locations', icon: MapPin, path: '/system/store-locations', roles: ['owner', 'super_admin', 'admin'] },
      { id: 'system-health', title: 'System Health', icon: Activity, path: '/system/health', permission: 'system.management' },
      { id: 'recycle-bin', title: 'Recycle Bin', icon: Archive, path: '/system/recycle-bin', permission: 'users.manage' },
    ],
  },
};

/**
 * Module order, following the business flow: set up master data, sell, run
 * operations, handle money, manage people, review reports, then the apps and admin.
 * Each module carries a `group` heading that the sidebar shows above its run.
 */
// The only top-level modules each limited role gets, in the sidebar and in the
// custom-permission picker. Every other module is hidden for that role even if a
// permission would otherwise open it. Roles not listed here are not limited.
const ROLE_MODULES = {
  sales_executive: new Set([
    'dashboard', 'approvals', 'masters', 'crm', 'sales-purchase', 'complaints', 'finance', 'my-account', 'customer-reviews',
  ]),
  finance_manager: new Set([
    'dashboard', 'approvals', 'masters', 'crm', 'sales-purchase', 'purchase', 'inventory', 'warehouse', 'complaints',
    'finance', 'reports', 'my-account', 'customer-reviews',
  ]),
};

const withRoleLimits = (section) => {
  const hiddenFor = Object.keys(ROLE_MODULES).filter((role) => !ROLE_MODULES[role].has(section.id));
  return hiddenFor.length
    ? { ...section, excludeRoles: [...(section.excludeRoles || []), ...hiddenFor] }
    : section;
};

export const getRoleMenuSections = () => [
  menuConfig.dashboard,
  menuConfig.approvals,
  menuConfig.masters,
  menuConfig.crm,
  menuConfig.salesPurchase,
  menuConfig.purchase,
  menuConfig.customerReviews,
  menuConfig.inventory,
  menuConfig.warehouse,
  menuConfig.complaints,
  menuConfig.finance,
  menuConfig.supplierIncentive,
  // People group: My Account sits with HR so the Finance heading is not split in two.
  menuConfig.myAccount,
  menuConfig.hrms,
  menuConfig.assets,
  menuConfig.reports,
  menuConfig.auditLogs,
  menuConfig.dealerApp,
  menuConfig.salesExecutive,
  menuConfig.deliveryExecutive,
  menuConfig.webManagement,
  menuConfig.userAccess,
  menuConfig.systemSettings,
].filter(Boolean).map(withRoleLimits);

export default menuConfig;
