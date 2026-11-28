import React, { useState, useEffect, useCallback } from "react";
import {
  Calendar,
  Clock,
  CheckCircle2,
  Search,
  Filter,
  RefreshCw,
  AlertCircle,
  ShieldCheck,
  MapPin,
  ExternalLink,
  Navigation,
  RotateCcw,
  UserCheck,
  UserX,
  Camera,
  ScanFace,
  Smartphone,
  Edit3,
  PlusCircle,
  Download,
} from "lucide-react";
import toast from "react-hot-toast";
import { useAuth } from "../../context/AuthContext";
import {
  getHRAttendanceReports,
  exportHRAttendanceMonthlyExcel,
  resetBiometricCredential,
  getPendingBiometricApprovals,
  approveBiometricRegistration,
  rejectBiometricRegistration,
} from "../../services/attendanceService";
import { getEmployees } from "../../services/employeeService";
import HRAttendanceEditModal from "../../components/attendance/HRAttendanceEditModal";
import { calculateLateArrival } from "../../utils/shiftTiming";

const getIstDateValue = (date = new Date()) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);

const shiftDateValue = (dateValue, offsetDays) => {
  const [year, month, day] = dateValue.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date.toISOString().slice(0, 10);
};

const AttendanceReports = () => {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === "SUPER_ADMIN";
  const [activeTab, setActiveTab] = useState("REPORTS"); // "REPORTS" | "FACE_APPROVALS"
  const [approvalTab, setApprovalTab] = useState("PENDING"); // "PENDING" | "APPROVED" | "REJECTED" | "ALL"
  const [approvalSearch, setApprovalSearch] = useState("");
  const [reports, setReports] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [employeesLoading, setEmployeesLoading] = useState(true);
  const [pendingApprovals, setPendingApprovals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [approvalsLoading, setApprovalsLoading] = useState(false);
  const [resettingId, setResettingId] = useState(null);
  const [actionId, setActionId] = useState(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, totalRecords: 0 });
  const [editingRecord, setEditingRecord] = useState(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const [defaultModalWorkMode, setDefaultModalWorkMode] = useState("OFFICE");
  const [selectedEmployeeId, setSelectedEmployeeId] = useState("");
  const [employeeMonth, setEmployeeMonth] = useState(() => getIstDateValue().slice(0, 7));
  const [employeeDateTo, setEmployeeDateTo] = useState(() => getIstDateValue());
  const [employeeDateFrom, setEmployeeDateFrom] = useState(() =>
    shiftDateValue(getIstDateValue(), -29)
  );
  const [employeeAttendance, setEmployeeAttendance] = useState([]);
  const [employeeAttendanceLoading, setEmployeeAttendanceLoading] = useState(false);
  const [employeeAttendancePage, setEmployeeAttendancePage] = useState(1);
  const employeeAttendancePageSize = 10;
  const [exportMonth, setExportMonth] = useState(() => getIstDateValue().slice(0, 7));
  const [exportingExcel, setExportingExcel] = useState(false);

  const handleExportMonthlyExcel = async ({ singleEmployee = false } = {}) => {
    try {
      setExportingExcel(true);
      const params = singleEmployee
        ? {
            employee_id: selectedEmployeeId,
            month: employeeMonth,
            date_from: employeeDateFrom,
            date_to: employeeDateTo,
          }
        : {
            month: exportMonth,
            search: searchTerm || undefined,
            status: statusFilter !== "ALL" ? statusFilter : undefined,
          };
      const { fileName } = await exportHRAttendanceMonthlyExcel(params);
      toast.success(`Exported ${fileName}`);
    } catch (err) {
      console.error("Failed to export monthly attendance:", err);
      let message = "Failed to export monthly attendance Excel.";
      if (err?.response?.data instanceof Blob) {
        try {
          const text = await err.response.data.text();
          const parsed = JSON.parse(text);
          if (parsed?.message) message = parsed.message;
        } catch {
          // ignore blob parse errors
        }
      } else if (err?.response?.data?.message) {
        message = err.response.data.message;
      }
      toast.error(message);
    } finally {
      setExportingExcel(false);
    }
  };

  const fetchPendingApprovals = async () => {
    try {
      setApprovalsLoading(true);
      const res = await getPendingBiometricApprovals();
      if (res?.data) {
        setPendingApprovals(res.data);
      }
    } catch (err) {
      console.error("Failed to fetch pending biometric approvals:", err);
    } finally {
      setApprovalsLoading(false);
    }
  };

  const handleApproveFace = async (id, employeeName) => {
    try {
      setActionId(id);
      await approveBiometricRegistration(id);
      toast.success(`Passkey approved for ${employeeName}. They can now mark attendance.`);
      fetchPendingApprovals();
    } catch (err) {
      console.error("Failed to approve biometric:", err);
      toast.error(err.response?.data?.message || "Failed to approve passkey.");
    } finally {
      setActionId(null);
    }
  };

  const handleRejectFace = async (id, employeeName) => {
    const reason = window.prompt(`Enter reason for rejecting the passkey registration for ${employeeName}:`, "Passkey registration needs to be repeated.");
    if (reason === null) return;

    try {
      setActionId(id);
      await rejectBiometricRegistration(id, reason);
      toast.success(`Passkey rejected for ${employeeName}.`);
      fetchPendingApprovals();
    } catch (err) {
      console.error("Failed to reject biometric:", err);
      toast.error(err.response?.data?.message || "Failed to reject passkey.");
    } finally {
      setActionId(null);
    }
  };

  const handleResetBiometric = async (employeeId, employeeName) => {
    if (!window.confirm(`Are you sure you want to reset biometric registration for ${employeeName}? They will be able to register a new biometric device on their next check-in.`)) {
      return;
    }

    try {
      setResettingId(employeeId);
      await resetBiometricCredential(employeeId);
      toast.success(`Biometric reset successfully for ${employeeName}.`);
      fetchReports();
      fetchPendingApprovals();
    } catch (err) {
      console.error("Failed to reset biometric:", err);
      toast.error(err.response?.data?.message || "Failed to reset biometric credential.");
    } finally {
      setResettingId(null);
    }
  };

  const fetchReports = async () => {
    try {
      setLoading(true);
      const res = await getHRAttendanceReports({
        search: searchTerm,
        status: statusFilter,
        date_from: dateFrom,
        date_to: dateTo,
        page: pagination.page,
        limit: 15,
      });

      if (res?.data) {
        const list = res.data.attendance || [];
        setReports(list);
        const pag = res.data.pagination;
        if (pag) {
          setPagination({
            page: pag.page || 1,
            totalPages: pag.totalPages || 1,
            totalRecords: pag.totalRecords || list.length,
          });
        }
      }
    } catch (err) {
      console.error("Failed to fetch HR attendance reports:", err);
    } finally {
      setLoading(false);
    }
  };

  const fetchEmployeeAttendance = useCallback(async () => {
    if (!selectedEmployeeId || !employeeDateFrom || !employeeDateTo) {
      setEmployeeAttendance([]);
      return;
    }

    try {
      setEmployeeAttendanceLoading(true);
      const res = await getHRAttendanceReports({
        employee_id: selectedEmployeeId,
        date_from: employeeDateFrom,
        date_to: employeeDateTo,
      });
      setEmployeeAttendance(res?.data?.attendance || []);
    } catch (err) {
      console.error("Failed to fetch selected employee attendance:", err);
      toast.error(err.response?.data?.message || "Could not load employee attendance.");
      setEmployeeAttendance([]);
    } finally {
      setEmployeeAttendanceLoading(false);
    }
  }, [selectedEmployeeId, employeeDateFrom, employeeDateTo]);

  useEffect(() => {
    fetchReports();
    fetchPendingApprovals();
  }, [searchTerm, statusFilter, dateFrom, dateTo, pagination.page]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) fetchEmployeeAttendance();
    });
    return () => {
      active = false;
    };
  }, [fetchEmployeeAttendance]);

  useEffect(() => {
    let active = true;
    const loadEmployees = async () => {
      try {
        const pageSize = 500;
        const firstPage = await getEmployees({ page: 1, limit: pageSize });
        const firstPageData = firstPage?.data;
        const totalPages = firstPageData?.pagination?.totalPages || 1;
        const remainingPages = await Promise.all(
          Array.from({ length: totalPages - 1 }, (_, index) =>
            getEmployees({ page: index + 2, limit: pageSize })
          )
        );
        const employeeList = [
          ...(firstPageData?.employees || []),
          ...remainingPages.flatMap((res) => res?.data?.employees || []),
        ];
        if (active) setEmployees(employeeList);
      } catch (err) {
        console.error("Failed to fetch employees for attendance management:", err);
        toast.error(err.response?.data?.message || "Could not load employees for attendance management.");
      } finally {
        if (active) setEmployeesLoading(false);
      }
    };

    loadEmployees();

    return () => {
      active = false;
    };
  }, []);

  const pendingApprovalsList = pendingApprovals.filter(a => a.approval_status === "PENDING_APPROVAL");
  const approvedList = pendingApprovals.filter(a => a.approval_status === "APPROVED");
  const rejectedList = pendingApprovals.filter(a => a.approval_status === "REJECTED");
  const pendingCount = pendingApprovalsList.length;
  const approvedCount = approvedList.length;
  const rejectedCount = rejectedList.length;
  const totalApprovalsCount = pendingApprovals.length;

  const displayedApprovals = pendingApprovals.filter((item) => {
    if (approvalTab === "PENDING" && item.approval_status !== "PENDING_APPROVAL") return false;
    if (approvalTab === "APPROVED" && item.approval_status !== "APPROVED") return false;
    if (approvalTab === "REJECTED" && item.approval_status !== "REJECTED") return false;

    if (approvalSearch.trim()) {
      const q = approvalSearch.toLowerCase().trim();
      const matchName = item.employee_name?.toLowerCase().includes(q);
      const matchCode = item.employee_code?.toLowerCase().includes(q);
      const matchDept = item.department_name?.toLowerCase().includes(q);
      const matchDesig = item.designation?.toLowerCase().includes(q);
      return matchName || matchCode || matchDept || matchDesig;
    }
    return true;
  });
  const employeeAttendanceTotalPages = Math.ceil(
    employeeAttendance.length / employeeAttendancePageSize
  );
  const currentEmployeeAttendancePage = Math.min(
    employeeAttendancePage,
    employeeAttendanceTotalPages || 1
  );
  const displayedEmployeeAttendance = employeeAttendance.slice(
    (currentEmployeeAttendancePage - 1) * employeeAttendancePageSize,
    currentEmployeeAttendancePage * employeeAttendancePageSize
  );

  return (
    <div style={{ padding: "24px", maxWidth: "1400px", margin: "0 auto", fontFamily: "Inter, sans-serif" }}>
      {/* Header Banner */}
      <div
        style={{
          background: "linear-gradient(135deg, #0f172a 0%, #1e293b 100%)",
          borderRadius: "16px",
          padding: "26px",
          color: "#ffffff",
          marginBottom: "24px",
          boxShadow: "0 10px 25px -5px rgba(15, 23, 42, 0.25)",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "16px" }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px" }}>
              <span
                style={{
                  background: "rgba(59, 130, 246, 0.2)",
                  color: "#60a5fa",
                  padding: "4px 12px",
                  borderRadius: "20px",
                  fontSize: "12px",
                  fontWeight: "600",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  border: "1px solid rgba(96, 165, 250, 0.3)",
                }}
              >
                <ShieldCheck size={14} /> Super Admin Control
              </span>
              <span
                style={{
                  background: "rgba(16, 185, 129, 0.2)",
                  color: "#34d399",
                  padding: "4px 12px",
                  borderRadius: "20px",
                  fontSize: "12px",
                  fontWeight: "600",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  border: "1px solid rgba(52, 211, 153, 0.3)",
                }}
              >
                <Navigation size={13} /> GPS, Passkey & Face Verified
              </span>
            </div>
            <h1 style={{ margin: 0, fontSize: "26px", fontWeight: "700" }}>
              Employee Attendance Security & Reports
            </h1>
            <p style={{ margin: "6px 0 0 0", color: "#94a3b8", fontSize: "14px" }}>
              Manage locked passkey and face registrations, reset employee credentials, and track GPS attendance.
            </p>
          </div>

          <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => {
                setEditingRecord(null);
                setDefaultModalWorkMode("OFFICE");
                setShowEditModal(true);
              }}
              style={{
                background: "#10b981",
                color: "#fff",
                border: "none",
                padding: "10px 18px",
                borderRadius: "10px",
                fontWeight: "700",
                fontSize: "13.5px",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: "8px",
                boxShadow: "0 4px 12px rgba(16, 185, 129, 0.3)",
              }}
            >
              <PlusCircle size={16} /> Mark / Edit Attendance
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingRecord(null);
                setDefaultModalWorkMode("WFH");
                setShowEditModal(true);
              }}
              style={{
                background: "#2563eb",
                color: "#fff",
                border: "none",
                padding: "10px 18px",
                borderRadius: "10px",
                fontWeight: "700",
                fontSize: "13.5px",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: "8px",
                boxShadow: "0 4px 12px rgba(37, 99, 235, 0.3)",
              }}
            >
              <span>🏠 Mark WFH</span>
            </button>
            <button
              type="button"
              onClick={() => { fetchReports(); fetchPendingApprovals(); }}
              style={{
                background: "#2563eb",
                color: "#fff",
                border: "none",
                padding: "10px 18px",
                borderRadius: "10px",
                fontWeight: "600",
                fontSize: "13.5px",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: "8px",
                boxShadow: "0 4px 12px rgba(37, 99, 235, 0.3)",
              }}
            >
              <RefreshCw size={16} className={loading || approvalsLoading ? "spin" : ""} /> Refresh Data
            </button>
          </div>
        </div>

        {/* Tab Switcher */}
        <div style={{ display: "flex", gap: "12px", marginTop: "24px", borderTop: "1px solid rgba(255, 255, 255, 0.1)", paddingTop: "18px" }}>
          <button
            onClick={() => setActiveTab("REPORTS")}
            style={{
              background: activeTab === "REPORTS" ? "#2563eb" : "rgba(255, 255, 255, 0.08)",
              color: activeTab === "REPORTS" ? "#ffffff" : "#94a3b8",
              border: "none",
              padding: "9px 18px",
              borderRadius: "10px",
              fontWeight: "700",
              fontSize: "13.5px",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "8px",
            }}
          >
            <Calendar size={16} /> Daily Attendance Logs
          </button>

          <button
            onClick={() => setActiveTab("FACE_APPROVALS")}
            style={{
              background: activeTab === "FACE_APPROVALS" ? "#10b981" : "rgba(255, 255, 255, 0.08)",
              color: activeTab === "FACE_APPROVALS" ? "#ffffff" : "#94a3b8",
              border: "none",
              padding: "9px 18px",
              borderRadius: "10px",
              fontWeight: "700",
              fontSize: "13.5px",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "8px",
            }}
          >
            <Camera size={16} /> Passkey HR Approvals
            {pendingCount > 0 && (
              <span style={{ background: "#ef4444", color: "#fff", fontSize: "11px", fontWeight: "800", padding: "2px 8px", borderRadius: "12px" }}>
                {pendingCount} Pending
              </span>
            )}
          </button>
        </div>
      </div>

      {/* TAB 1: PASSKEY HR APPROVALS */}
      {activeTab === "FACE_APPROVALS" ? (
        <div style={{ background: "#ffffff", borderRadius: "12px", padding: "24px", border: "1px solid #e2e8f0" }}>
          {/* Section Header & Sub-filter controls */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "16px", marginBottom: "20px" }}>
            <div>
              <h3 style={{ margin: "0 0 6px 0", fontSize: "20px", fontWeight: "700", color: "#0f172a" }}>
                🔐 {approvalTab === "PENDING"
                  ? `Pending Passkey Approvals (${pendingCount})`
                  : approvalTab === "APPROVED"
                  ? `Approved Passkeys (${approvedCount})`
                  : approvalTab === "REJECTED"
                  ? `Rejected Passkeys (${rejectedCount})`
                  : `All Passkey Registrations (${totalApprovalsCount})`}
              </h3>
              <p style={{ margin: 0, color: "#64748b", fontSize: "13.5px" }}>
                {approvalTab === "PENDING"
                  ? "Review legacy pending registrations. New passkeys and face templates activate immediately without HR approval."
                  : approvalTab === "APPROVED"
                  ? "Employees with active, locked passkeys and face templates who are authorized to mark attendance."
                  : approvalTab === "REJECTED"
                  ? "Registrations rejected by HR. HR must reset the credential before an employee can register again."
                  : "Directory of employee passkey registrations and their current approval status."}
              </p>
            </div>

            {/* Sub-tab Filter Pills */}
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              <button
                onClick={() => setApprovalTab("PENDING")}
                style={{
                  padding: "8px 16px",
                  borderRadius: "20px",
                  fontSize: "13px",
                  fontWeight: "700",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  border: approvalTab === "PENDING" ? "2px solid #d97706" : "1px solid #e2e8f0",
                  background: approvalTab === "PENDING" ? "#fef3c7" : "#f8fafc",
                  color: approvalTab === "PENDING" ? "#b45309" : "#64748b",
                  transition: "all 0.15s ease",
                }}
              >
                ⏳ Pending Review
                <span
                  style={{
                    background: approvalTab === "PENDING" ? "#b45309" : "#cbd5e1",
                    color: "#fff",
                    borderRadius: "10px",
                    padding: "1px 7px",
                    fontSize: "11px",
                    fontWeight: "800",
                  }}
                >
                  {pendingCount}
                </span>
              </button>

              <button
                onClick={() => setApprovalTab("APPROVED")}
                style={{
                  padding: "8px 16px",
                  borderRadius: "20px",
                  fontSize: "13px",
                  fontWeight: "700",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  border: approvalTab === "APPROVED" ? "2px solid #16a34a" : "1px solid #e2e8f0",
                  background: approvalTab === "APPROVED" ? "#dcfce7" : "#f8fafc",
                  color: approvalTab === "APPROVED" ? "#15803d" : "#64748b",
                  transition: "all 0.15s ease",
                }}
              >
                ✅ Approved
                <span
                  style={{
                    background: approvalTab === "APPROVED" ? "#16a34a" : "#cbd5e1",
                    color: "#fff",
                    borderRadius: "10px",
                    padding: "1px 7px",
                    fontSize: "11px",
                    fontWeight: "800",
                  }}
                >
                  {approvedCount}
                </span>
              </button>

              <button
                onClick={() => setApprovalTab("REJECTED")}
                style={{
                  padding: "8px 16px",
                  borderRadius: "20px",
                  fontSize: "13px",
                  fontWeight: "700",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  border: approvalTab === "REJECTED" ? "2px solid #dc2626" : "1px solid #e2e8f0",
                  background: approvalTab === "REJECTED" ? "#fee2e2" : "#f8fafc",
                  color: approvalTab === "REJECTED" ? "#b91c1c" : "#64748b",
                  transition: "all 0.15s ease",
                }}
              >
                ❌ Rejected
                <span
                  style={{
                    background: approvalTab === "REJECTED" ? "#dc2626" : "#cbd5e1",
                    color: "#fff",
                    borderRadius: "10px",
                    padding: "1px 7px",
                    fontSize: "11px",
                    fontWeight: "800",
                  }}
                >
                  {rejectedCount}
                </span>
              </button>

              <button
                onClick={() => setApprovalTab("ALL")}
                style={{
                  padding: "8px 16px",
                  borderRadius: "20px",
                  fontSize: "13px",
                  fontWeight: "700",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  border: approvalTab === "ALL" ? "2px solid #2563eb" : "1px solid #e2e8f0",
                  background: approvalTab === "ALL" ? "#eff6ff" : "#f8fafc",
                  color: approvalTab === "ALL" ? "#1d4ed8" : "#64748b",
                  transition: "all 0.15s ease",
                }}
              >
                📋 All ({totalApprovalsCount})
              </button>
            </div>
          </div>

          {/* Quick Search Bar within Face Approvals */}
          <div style={{ marginBottom: "20px", position: "relative", maxWidth: "450px" }}>
            <Search size={16} style={{ position: "absolute", left: "12px", top: "50%", transform: "translateY(-50%)", color: "#94a3b8" }} />
            <input
              type="text"
              placeholder="Search employee name, code, or department..."
              value={approvalSearch}
              onChange={(e) => setApprovalSearch(e.target.value)}
              style={{
                width: "100%",
                padding: "8px 12px 8px 36px",
                borderRadius: "8px",
                border: "1px solid #cbd5e1",
                fontSize: "13.5px",
                outline: "none",
              }}
            />
          </div>

          {/* Content Area */}
          {approvalsLoading ? (
            <div style={{ textAlign: "center", padding: "40px", color: "#64748b" }}>
              <RefreshCw size={28} className="spin" style={{ marginBottom: "8px" }} />
              <p>Loading biometric registrations...</p>
            </div>
          ) : approvalTab === "PENDING" && pendingCount === 0 ? (
            <div style={{ textAlign: "center", padding: "48px 24px", background: "#f8fafc", borderRadius: "14px", border: "1px dashed #cbd5e1" }}>
              <CheckCircle2 size={44} style={{ color: "#10b981", marginBottom: "10px" }} />
              <h4 style={{ margin: "0 0 6px 0", color: "#1e293b", fontSize: "17px", fontWeight: "700" }}>All Passkey Registrations Approved!</h4>
              <p style={{ margin: "0 0 16px 0", fontSize: "13.5px", color: "#64748b" }}>
                There are no pending employee passkey registrations requiring HR review right now.
              </p>
              {approvedCount > 0 && (
                <button
                  onClick={() => setApprovalTab("APPROVED")}
                  style={{
                    background: "#166534",
                    color: "#fff",
                    border: "none",
                    padding: "9px 20px",
                    borderRadius: "8px",
                    fontWeight: "600",
                    fontSize: "13.5px",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  <UserCheck size={16} /> View Approved Employees ({approvedCount})
                </button>
              )}
            </div>
          ) : displayedApprovals.length === 0 ? (
            <div style={{ textAlign: "center", padding: "48px 24px", background: "#f8fafc", borderRadius: "14px", border: "1px dashed #cbd5e1" }}>
              <AlertCircle size={40} style={{ color: "#94a3b8", marginBottom: "10px" }} />
              <h4 style={{ margin: "0 0 4px 0", color: "#1e293b", fontSize: "16px" }}>No Registrations Found</h4>
              <p style={{ margin: 0, fontSize: "13.5px", color: "#64748b" }}>
                {approvalSearch
                  ? "No employee records matched your search query."
                  : `No records found in ${approvalTab.toLowerCase()} category.`}
              </p>
            </div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: "20px" }}>
              {displayedApprovals.map((item) => (
                <div
                  key={item.id}
                  style={{
                    background: "#f8fafc",
                    border:
                      item.approval_status === "PENDING_APPROVAL"
                        ? "2px solid #f59e0b"
                        : item.approval_status === "APPROVED"
                        ? "1px solid #86efac"
                        : "1px solid #fca5a5",
                    borderRadius: "14px",
                    padding: "18px",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    boxShadow: item.approval_status === "PENDING_APPROVAL" ? "0 4px 12px rgba(245, 158, 11, 0.1)" : "none",
                  }}
                >
                  <div>
                    {/* Header Info */}
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "12px" }}>
                      <div>
                        <div style={{ fontWeight: "700", fontSize: "16px", color: "#0f172a" }}>{item.employee_name}</div>
                        <div style={{ fontSize: "12px", color: "#2563eb", fontWeight: "600" }}>{item.employee_code || `#${item.employee_id}`}</div>
                        <div style={{ fontSize: "12px", color: "#64748b" }}>{item.department_name} • {item.designation || item.role}</div>
                      </div>

                      <span
                        style={{
                          fontSize: "11px",
                          fontWeight: "700",
                          padding: "4px 10px",
                          borderRadius: "12px",
                          background:
                            item.approval_status === "APPROVED"
                              ? "#dcfce7"
                              : item.approval_status === "PENDING_APPROVAL"
                              ? "#fef3c7"
                              : "#fee2e2",
                          color:
                            item.approval_status === "APPROVED"
                              ? "#15803d"
                              : item.approval_status === "PENDING_APPROVAL"
                              ? "#b45309"
                              : "#b91c1c",
                          border:
                            item.approval_status === "APPROVED"
                              ? "1px solid #bbf7d0"
                              : item.approval_status === "PENDING_APPROVAL"
                              ? "1px solid #fde68a"
                              : "1px solid #fecaca",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "4px",
                        }}
                      >
                        {item.approval_status === "APPROVED" && <CheckCircle2 size={12} />}
                        {item.approval_status === "APPROVED"
                          ? "Approved"
                          : item.approval_status === "PENDING_APPROVAL"
                          ? "⏳ Pending Review"
                          : "✕ Rejected"}
                      </span>
                    </div>

                    {/* Passkey proof is verified by the server; private key material is never displayed. */}
                    <div
                      style={{
                        width: "100%",
                        height: "200px",
                        background: "#020617",
                        borderRadius: "10px",
                        overflow: "hidden",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        marginBottom: "12px",
                        border: "1px solid #e2e8f0",
                      }}
                    >
                      <div style={{ color: "#94a3b8", fontSize: "13px", textAlign: "center" }}>
                        <ScanFace size={32} style={{ marginBottom: "6px" }} />
                        <br /> {item.passkey_ready ? "Passkey registered; key verified server-side" : "Passkey re-enrollment required"}
                      </div>
                    </div>

                    <div style={{ fontSize: "12px", color: "#64748b", marginBottom: "16px", lineHeight: "1.6" }}>
                      <div><strong>Device:</strong> {item.device_info || "Mobile Device"}</div>
                      <div><strong>Registered:</strong> {new Date(item.registered_at).toLocaleString("en-IN")}</div>
                      {item.approval_status === "APPROVED" && item.approved_at && (
                        <div style={{ color: "#166534" }}>
                          <strong>Approved At:</strong> {new Date(item.approved_at).toLocaleString("en-IN")}
                          {item.approved_by_name && <span> by <em>{item.approved_by_name}</em></span>}
                        </div>
                      )}
                      {item.rejection_reason && (
                        <div style={{ color: "#ef4444", marginTop: "4px", background: "#fef2f2", padding: "4px 8px", borderRadius: "6px", border: "1px solid #fee2e2" }}>
                          <strong>Rejection Reason:</strong> {item.rejection_reason}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Actions based on approval status */}
                  {item.approval_status === "PENDING_APPROVAL" ? (
                    <div style={{ display: "flex", gap: "10px" }}>
                      <button
                        onClick={() => handleRejectFace(item.id, item.employee_name)}
                        disabled={actionId === item.id}
                        style={{
                          flex: 1,
                          background: "#fff1f2",
                          color: "#e11d48",
                          border: "1px solid #fecdd3",
                          padding: "10px",
                          borderRadius: "8px",
                          fontWeight: "700",
                          fontSize: "13px",
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: "6px",
                        }}
                      >
                        <UserX size={15} /> Reject
                      </button>
                      <button
                        onClick={() => handleApproveFace(item.id, item.employee_name)}
                        disabled={actionId === item.id}
                        style={{
                          flex: 1,
                          background: "#166534",
                          color: "#ffffff",
                          border: "none",
                          padding: "10px",
                          borderRadius: "8px",
                          fontWeight: "700",
                          fontSize: "13px",
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: "6px",
                          boxShadow: "0 2px 8px rgba(22, 101, 52, 0.3)",
                        }}
                      >
                        <UserCheck size={15} /> Approve Passkey
                      </button>
                    </div>
                  ) : item.approval_status === "APPROVED" ? (
                    <div style={{ display: "flex", gap: "8px" }}>
                      <button
                        onClick={() => handleRejectFace(item.id, item.employee_name)}
                        disabled={actionId === item.id}
                        title="Revoke approval and block biometric check-in"
                        style={{
                          flex: 1,
                          background: "#fff1f2",
                          color: "#e11d48",
                          border: "1px solid #fecdd3",
                          padding: "8px",
                          borderRadius: "8px",
                          fontWeight: "600",
                          fontSize: "12px",
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: "5px",
                        }}
                      >
                        <UserX size={13} /> Revoke / Reject
                      </button>
                      <button
                        onClick={() => handleResetBiometric(item.employee_id, item.employee_name)}
                        disabled={resettingId === item.employee_id}
                        title="Reset biometric registration so employee can register anew"
                        style={{
                          flex: 1,
                          background: "#f1f5f9",
                          color: "#475569",
                          border: "1px solid #cbd5e1",
                          padding: "8px",
                          borderRadius: "8px",
                          fontWeight: "600",
                          fontSize: "12px",
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: "5px",
                        }}
                      >
                        <RotateCcw size={13} className={resettingId === item.employee_id ? "spin" : ""} /> Reset Biometric
                      </button>
                    </div>
                  ) : (
                    /* REJECTED */
                    <div style={{ display: "flex", gap: "8px" }}>
                      <button
                        onClick={() => handleApproveFace(item.id, item.employee_name)}
                        disabled={actionId === item.id}
                        style={{
                          flex: 1,
                          background: "#166534",
                          color: "#ffffff",
                          border: "none",
                          padding: "8px",
                          borderRadius: "8px",
                          fontWeight: "600",
                          fontSize: "12px",
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: "5px",
                        }}
                      >
                        <UserCheck size={13} /> Re-Approve
                      </button>
                      <button
                        onClick={() => handleResetBiometric(item.employee_id, item.employee_name)}
                        disabled={resettingId === item.employee_id}
                        style={{
                          flex: 1,
                          background: "#f1f5f9",
                          color: "#475569",
                          border: "1px solid #cbd5e1",
                          padding: "8px",
                          borderRadius: "8px",
                          fontWeight: "600",
                          fontSize: "12px",
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: "5px",
                        }}
                      >
                        <RotateCcw size={13} className={resettingId === item.employee_id ? "spin" : ""} /> Reset
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* TAB 2: DAILY ATTENDANCE LOGS (Existing Filter Bar & Table) */
        <>
          {/* Filter Bar */}
      <div
        style={{
          background: "linear-gradient(135deg, #0f172a 0%, #1e293b 100%)",
          borderRadius: "16px",
          padding: "26px",
          color: "#ffffff",
          marginBottom: "24px",
          boxShadow: "0 10px 25px -5px rgba(15, 23, 42, 0.25)",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "16px" }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px" }}>
              <span
                style={{
                  background: "rgba(59, 130, 246, 0.2)",
                  color: "#60a5fa",
                  padding: "4px 12px",
                  borderRadius: "20px",
                  fontSize: "12px",
                  fontWeight: "600",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  border: "1px solid rgba(96, 165, 250, 0.3)",
                }}
              >
                <ShieldCheck size={14} /> HR & Executive Control
              </span>
              <span
                style={{
                  background: "rgba(16, 185, 129, 0.2)",
                  color: "#34d399",
                  padding: "4px 12px",
                  borderRadius: "20px",
                  fontSize: "12px",
                  fontWeight: "600",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  border: "1px solid rgba(52, 211, 153, 0.3)",
                }}
              >
                <Navigation size={13} /> GPS Location Verified
              </span>
            </div>
            <h1 style={{ margin: 0, fontSize: "26px", fontWeight: "700" }}>
              Employee Biometric Attendance & Location Reports
            </h1>
            <p style={{ margin: "6px 0 0 0", color: "#94a3b8", fontSize: "14px" }}>
              Real-time mobile biometric check-ins, shift duration, and exact GPS login/logout locations.
            </p>
          </div>

          <div style={{ display: "flex", gap: "12px", alignItems: "center", flexWrap: "wrap" }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                background: "rgba(255, 255, 255, 0.08)",
                padding: "6px 10px",
                borderRadius: "10px",
                border: "1px solid rgba(255, 255, 255, 0.14)",
              }}
            >
              <input
                type="month"
                aria-label="Export attendance month"
                value={exportMonth}
                max={getIstDateValue().slice(0, 7)}
                onChange={(e) => {
                  if (e.target.value) setExportMonth(e.target.value);
                }}
                style={{
                  background: "#0f172a",
                  color: "#fff",
                  border: "1px solid rgba(148, 163, 184, 0.35)",
                  borderRadius: "6px",
                  padding: "6px 8px",
                  fontSize: "13px",
                  colorScheme: "dark",
                }}
              />
              <button
                type="button"
                onClick={() => handleExportMonthlyExcel({ singleEmployee: false })}
                disabled={exportingExcel}
                style={{
                  background: "#10b981",
                  color: "#fff",
                  border: "none",
                  padding: "8px 14px",
                  borderRadius: "8px",
                  fontWeight: "700",
                  fontSize: "13px",
                  cursor: exportingExcel ? "not-allowed" : "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  opacity: exportingExcel ? 0.7 : 1,
                }}
              >
                <Download size={15} />
                {exportingExcel ? "Exporting..." : "Export Monthly Excel"}
              </button>
            </div>
            <button
              onClick={fetchReports}
              style={{
                background: "#2563eb",
                color: "#fff",
                border: "none",
                padding: "10px 18px",
                borderRadius: "10px",
                fontWeight: "600",
                fontSize: "13.5px",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: "8px",
                boxShadow: "0 4px 12px rgba(37, 99, 235, 0.3)",
              }}
            >
              <RefreshCw size={16} className={loading ? "spin" : ""} /> Refresh Logs
            </button>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div
        style={{
          background: "#ffffff",
          borderRadius: "12px",
          padding: "16px 20px",
          marginBottom: "24px",
          border: "1px solid #e2e8f0",
          display: "flex",
          gap: "16px",
          alignItems: "center",
          flexWrap: "wrap",
        }}
      >
        <div style={{ flex: 1, minWidth: "240px", position: "relative" }}>
          <Search size={18} style={{ position: "absolute", left: "14px", top: "50%", transform: "translateY(-50%)", color: "#64748b" }} />
          <input
            type="text"
            placeholder="Search employee name, code, or department..."
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setPagination((current) => ({ ...current, page: 1 }));
            }}
            style={{
              width: "100%",
              padding: "10px 14px 10px 42px",
              borderRadius: "8px",
              border: "1px solid #cbd5e1",
              fontSize: "14px",
              outline: "none",
            }}
          />
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <Filter size={16} style={{ color: "#64748b" }} />
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPagination((current) => ({ ...current, page: 1 }));
            }}
            style={{
              padding: "10px 14px",
              borderRadius: "8px",
              border: "1px solid #cbd5e1",
              fontSize: "14px",
              background: "#fff",
              outline: "none",
            }}
          >
            <option value="ALL">All Statuses</option>
            <option value="PRESENT">Present</option>
            <option value="WFH">🏠 Work From Home (WFH)</option>
            <option value="LATE">Late</option>
            <option value="WEEK_OFF">Week Off</option>
            <option value="ON_LEAVE">On Leave</option>
            <option value="ABSENT">Absent</option>
          </select>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPagination((current) => ({ ...current, page: 1 }));
            }}
            style={{ padding: "9px 12px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "13px" }}
          />
          <span style={{ color: "#94a3b8" }}>to</span>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPagination((current) => ({ ...current, page: 1 }));
            }}
            style={{ padding: "9px 12px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "13px" }}
          />
        </div>
      </div>

      <section
        aria-labelledby="employee-attendance-history-heading"
        style={{
          background: "#ffffff",
          borderRadius: "12px",
          border: "1px solid #e2e8f0",
          marginBottom: "24px",
          overflow: "hidden",
        }}
      >
        <div style={{ padding: "18px 20px", borderBottom: "1px solid #e2e8f0" }}>
          <h2
            id="employee-attendance-history-heading"
            style={{ margin: 0, color: "#0f172a", fontSize: "18px" }}
          >
            Individual employee attendance
          </h2>
          <p style={{ margin: "5px 0 0", color: "#64748b", fontSize: "13px" }}>
            Select an employee to review and edit each day. Dates without an attendance record are shown as Absent.
          </p>
        </div>

        <div
          style={{
            display: "flex",
            gap: "12px",
            alignItems: "end",
            flexWrap: "wrap",
            padding: "16px 20px",
          }}
        >
          <label style={{ flex: "1 1 280px", color: "#334155", fontSize: "12px", fontWeight: 700 }}>
            Employee
            <select
              value={selectedEmployeeId}
              onChange={(event) => {
                setSelectedEmployeeId(event.target.value);
                setEmployeeAttendancePage(1);
              }}
              disabled={employeesLoading}
              style={{
                display: "block",
                width: "100%",
                marginTop: "6px",
                padding: "10px 12px",
                border: "1px solid #cbd5e1",
                borderRadius: "8px",
                background: "#fff",
                color: "#0f172a",
                fontSize: "14px",
              }}
            >
              <option value="">
                {employeesLoading ? "Loading employees..." : "Select an employee"}
              </option>
              {employees.map((employee) => {
                const employeeId = employee.employee_id || employee.id;
                return (
                  <option key={employeeId} value={employeeId}>
                    {employee.employee_name || employee.full_name}
                    {employee.employee_code ? ` (${employee.employee_code})` : ""}
                  </option>
                );
              })}
            </select>
          </label>

          <label style={{ color: "#334155", fontSize: "12px", fontWeight: 700 }}>
            Month
            <input
              type="month"
              value={employeeMonth}
              max={getIstDateValue().slice(0, 7)}
              onChange={(event) => {
                const month = event.target.value;
                if (!month) return;
                const [year, monthNumber] = month.split("-").map(Number);
                const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
                const today = getIstDateValue();
                const monthEnd = `${month}-${String(lastDay).padStart(2, "0")}`;
                setEmployeeMonth(month);
                setEmployeeDateFrom(`${month}-01`);
                setEmployeeDateTo(monthEnd > today ? today : monthEnd);
                setEmployeeAttendancePage(1);
              }}
              style={{
                display: "block",
                marginTop: "6px",
                padding: "9px 10px",
                border: "1px solid #cbd5e1",
                borderRadius: "8px",
                fontSize: "13px",
              }}
            />
          </label>

          <label style={{ color: "#334155", fontSize: "12px", fontWeight: 700 }}>
            From
            <input
              type="date"
              value={employeeDateFrom}
              max={employeeDateTo || getIstDateValue()}
              onChange={(event) => {
                setEmployeeDateFrom(event.target.value);
                setEmployeeAttendancePage(1);
              }}
              style={{
                display: "block",
                marginTop: "6px",
                padding: "9px 10px",
                border: "1px solid #cbd5e1",
                borderRadius: "8px",
                fontSize: "13px",
              }}
            />
          </label>

          <label style={{ color: "#334155", fontSize: "12px", fontWeight: 700 }}>
            To
            <input
              type="date"
              value={employeeDateTo}
              min={employeeDateFrom || undefined}
              max={getIstDateValue()}
              onChange={(event) => {
                setEmployeeDateTo(event.target.value);
                setEmployeeAttendancePage(1);
              }}
              style={{
                display: "block",
                marginTop: "6px",
                padding: "9px 10px",
                border: "1px solid #cbd5e1",
                borderRadius: "8px",
                fontSize: "13px",
              }}
            />
          </label>

          <button
            type="button"
            onClick={() => {
              const employee = employees.find(
                (item) => String(item.employee_id || item.id) === selectedEmployeeId
              );
              setEditingRecord({
                employee_id: Number(selectedEmployeeId),
                employee_name: employee?.employee_name || employee?.full_name,
                employee_code: employee?.employee_code,
                department_name: employee?.department_name,
                date: employeeDateTo,
              });
              setDefaultModalWorkMode("OFFICE");
              setShowEditModal(true);
            }}
            disabled={!selectedEmployeeId}
            style={{
              padding: "10px 14px",
              border: 0,
              borderRadius: "8px",
              background: selectedEmployeeId ? "#10b981" : "#cbd5e1",
              color: "#fff",
              fontWeight: 700,
              cursor: selectedEmployeeId ? "pointer" : "not-allowed",
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
            }}
          >
            <PlusCircle size={15} /> Mark attendance
          </button>

          <button
            type="button"
            onClick={() => handleExportMonthlyExcel({ singleEmployee: true })}
            disabled={!selectedEmployeeId || exportingExcel}
            style={{
              padding: "10px 14px",
              border: 0,
              borderRadius: "8px",
              background: selectedEmployeeId ? "#2563eb" : "#cbd5e1",
              color: "#fff",
              fontWeight: 700,
              cursor: selectedEmployeeId && !exportingExcel ? "pointer" : "not-allowed",
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              opacity: exportingExcel ? 0.7 : 1,
            }}
          >
            <Download size={15} /> {exportingExcel ? "Exporting..." : "Export Excel"}
          </button>
        </div>

        {selectedEmployeeId && (
          <div style={{ borderTop: "1px solid #e2e8f0", overflowX: "auto" }}>
            {(() => {
              const selectedEmployee = employees.find(
                (item) => String(item.employee_id || item.id) === selectedEmployeeId
              );
              const presentCount = employeeAttendance.filter(
                (record) => !["ABSENT", "NOT_CHECKED_IN"].includes(String(record.status || "").toUpperCase())
              ).length;
              const absentCount = employeeAttendance.filter((record) =>
                ["ABSENT", "NOT_CHECKED_IN"].includes(String(record.status || "").toUpperCase())
              ).length;
              const totalHours = employeeAttendance.reduce(
                (sum, record) => sum + Number(record.live_hours || 0),
                0
              );
              const payrollLabel = String(selectedEmployee?.payroll_type || "MONTHLY").replaceAll("_", " ");

              return (
                <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", padding: "12px 16px", borderBottom: "1px solid #e2e8f0", background: "#f8fafc" }}>
                  <span style={{ padding: "6px 9px", borderRadius: "7px", background: "#fff", border: "1px solid #e2e8f0" }}>
                    Payroll: <strong>{payrollLabel}</strong>
                  </span>
                  <span style={{ padding: "6px 9px", borderRadius: "7px", background: "#fff", border: "1px solid #e2e8f0" }}>
                    Present: <strong>{presentCount}</strong>
                  </span>
                  <span style={{ padding: "6px 9px", borderRadius: "7px", background: "#fff", border: "1px solid #e2e8f0" }}>
                    Absent: <strong>{absentCount}</strong>
                  </span>
                  <span style={{ padding: "6px 9px", borderRadius: "7px", background: "#fff", border: "1px solid #e2e8f0" }}>
                    Total hours: <strong>{totalHours.toFixed(2)}</strong>
                  </span>
                </div>
              );
            })()}
            {employeeAttendanceLoading ? (
              <div style={{ padding: "28px", textAlign: "center", color: "#64748b" }}>
                <RefreshCw size={22} className="spin" /> Loading selected employee attendance...
              </div>
            ) : employeeAttendance.length === 0 ? (
              <div style={{ padding: "24px", textAlign: "center", color: "#64748b" }}>
                No attendance dates found in this range.
              </div>
            ) : (
              <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: "13px" }}>
                <thead>
                  <tr style={{ background: "#f8fafc", color: "#475569" }}>
                    <th style={{ padding: "11px 16px" }}>Date</th>
                    <th style={{ padding: "11px 16px" }}>Check-in</th>
                    <th style={{ padding: "11px 16px" }}>Check-out</th>
                    <th style={{ padding: "11px 16px" }}>Hours</th>
                    <th style={{ padding: "11px 16px" }}>Status</th>
                    <th style={{ padding: "11px 16px", textAlign: "right" }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {displayedEmployeeAttendance.map((record) => {
                    const status = String(record.status || "ABSENT").toUpperCase();
                    const isAbsent = status === "ABSENT" || status === "NOT_CHECKED_IN";
                    return (
                      <tr key={`${record.employee_id}-${String(record.date).slice(0, 10)}`} style={{ borderTop: "1px solid #f1f5f9" }}>
                        <td style={{ padding: "11px 16px", color: "#0f172a", fontWeight: 600 }}>
                          {String(record.date).slice(0, 10)}
                        </td>
                        <td style={{ padding: "11px 16px" }}>
                          {record.check_in_time
                            ? new Date(record.check_in_time).toLocaleTimeString("en-IN", {
                                timeZone: "Asia/Kolkata",
                                hour: "2-digit",
                                minute: "2-digit",
                              })
                            : "--"}
                        </td>
                        <td style={{ padding: "11px 16px" }}>
                          {record.check_out_time
                            ? new Date(record.check_out_time).toLocaleTimeString("en-IN", {
                                timeZone: "Asia/Kolkata",
                                hour: "2-digit",
                                minute: "2-digit",
                              })
                            : "--"}
                        </td>
                        <td style={{ padding: "11px 16px" }}>
                          {Number(record.live_hours || 0).toFixed(2)}
                        </td>
                        <td style={{ padding: "11px 16px" }}>
                          <span
                            style={{
                              display: "inline-block",
                              padding: "4px 8px",
                              borderRadius: "999px",
                              background: isAbsent ? "#fee2e2" : "#dcfce7",
                              color: isAbsent ? "#b91c1c" : "#15803d",
                              fontWeight: 700,
                              fontSize: "11px",
                            }}
                          >
                            {isAbsent ? "ABSENT" : status.replaceAll("_", " ")}
                          </span>
                        </td>
                        <td style={{ padding: "11px 16px", textAlign: "right" }}>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingRecord({ ...record, raw_attendance_status: status });
                              setDefaultModalWorkMode(record.work_mode || "OFFICE");
                              setShowEditModal(true);
                            }}
                            style={{
                              padding: "6px 10px",
                              border: "1px solid #bfdbfe",
                              borderRadius: "7px",
                              background: "#eff6ff",
                              color: "#1d4ed8",
                              fontWeight: 700,
                              cursor: "pointer",
                            }}
                          >
                            Edit
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            {!employeeAttendanceLoading && employeeAttendance.length > 0 && (
              <nav
                aria-label="Employee attendance pages"
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "12px",
                  padding: "12px 16px",
                  borderTop: "1px solid #e2e8f0",
                }}
              >
                <span style={{ color: "#64748b", fontSize: "13px" }}>
                  Showing {(currentEmployeeAttendancePage - 1) * employeeAttendancePageSize + 1}-
                  {Math.min(currentEmployeeAttendancePage * employeeAttendancePageSize, employeeAttendance.length)}
                  {" "}of {employeeAttendance.length} days
                </span>
                <div style={{ display: "flex", gap: "8px" }}>
                  <button
                    type="button"
                    onClick={() => setEmployeeAttendancePage((page) => Math.max(1, Math.min(page, employeeAttendanceTotalPages) - 1))}
                    disabled={currentEmployeeAttendancePage <= 1}
                    style={{
                      padding: "7px 12px",
                      border: "1px solid #cbd5e1",
                      borderRadius: "7px",
                      background: currentEmployeeAttendancePage <= 1 ? "#f1f5f9" : "#fff",
                      color: currentEmployeeAttendancePage <= 1 ? "#94a3b8" : "#334155",
                      cursor: currentEmployeeAttendancePage <= 1 ? "not-allowed" : "pointer",
                    }}
                  >
                    Previous
                  </button>
                  <span style={{ alignSelf: "center", color: "#475569", fontSize: "13px" }}>
                    Page {currentEmployeeAttendancePage} of {employeeAttendanceTotalPages}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setEmployeeAttendancePage((page) =>
                        Math.min(employeeAttendanceTotalPages, Math.min(page, employeeAttendanceTotalPages) + 1)
                      )
                    }
                    disabled={currentEmployeeAttendancePage >= employeeAttendanceTotalPages}
                    style={{
                      padding: "7px 12px",
                      border: "1px solid #cbd5e1",
                      borderRadius: "7px",
                      background: currentEmployeeAttendancePage >= employeeAttendanceTotalPages ? "#f1f5f9" : "#fff",
                      color: currentEmployeeAttendancePage >= employeeAttendanceTotalPages ? "#94a3b8" : "#334155",
                      cursor: currentEmployeeAttendancePage >= employeeAttendanceTotalPages ? "not-allowed" : "pointer",
                    }}
                  >
                    Next
                  </button>
                </div>
              </nav>
            )}
          </div>
        )}
      </section>

      {/* Attendance Log Table */}
      <div style={{ background: "#ffffff", borderRadius: "12px", border: "1px solid #e2e8f0", overflow: "hidden" }}>
        {loading ? (
          <div style={{ textAlign: "center", padding: "50px 0", color: "#64748b" }}>
            <RefreshCw size={32} style={{ animation: "spin 1s linear infinite", marginBottom: "12px" }} />
            <p>Loading employee attendance logs...</p>
          </div>
        ) : reports.length === 0 ? (
          <div style={{ textAlign: "center", padding: "48px 24px", color: "#64748b" }}>
            <AlertCircle size={40} style={{ color: "#94a3b8", marginBottom: "12px" }} />
            <h3 style={{ margin: "0 0 4px 0", color: "#334155" }}>No Attendance Reports Found</h3>
            <p style={{ margin: 0, fontSize: "14px" }}>
              {searchTerm ? "No employee records match your search criteria." : "No biometric attendance logs have been recorded for the selected period."}
            </p>
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: "14px" }}>
              <thead>
                <tr style={{ background: "#f8fafc", borderBottom: "1px solid #e2e8f0", color: "#475569", fontWeight: "600" }}>
                  <th style={{ padding: "14px 18px" }}>Employee</th>
                  <th style={{ padding: "14px 18px" }}>Department / Role</th>
                  <th style={{ padding: "14px 18px" }}>Date</th>
                  <th style={{ padding: "14px 18px" }}>Check-In {isSuperAdmin ? "(Time & Location)" : "Time"}</th>
                  <th style={{ padding: "14px 18px" }}>Check-Out {isSuperAdmin ? "(Time & Location)" : "Time"}</th>
                  <th style={{ padding: "14px 18px" }}>Shift Hours</th>
                  <th style={{ padding: "14px 18px" }}>Status</th>
                  <th style={{ padding: "14px 18px", textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {reports.map((row) => {
                  const checkIn = row.check_in_time
                    ? new Date(row.check_in_time).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })
                    : "--";
                  const checkOut = row.check_out_time
                    ? new Date(row.check_out_time).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })
                    : "--";

                  return (
                    <tr key={row.id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                      <td style={{ padding: "14px 18px" }}>
                        <div style={{ fontWeight: "700", color: "#0f172a" }}>{row.employee_name || "Employee"}</div>
                        <div style={{ fontSize: "12px", color: "#2563eb", fontWeight: "600" }}>{row.employee_code || `#${row.employee_id}`}</div>
                        {row.shift_timing_type === "CUSTOM" && (
                          <span
                            style={{
                              fontSize: "10px",
                              fontWeight: "700",
                              padding: "1px 6px",
                              borderRadius: "4px",
                              background: "#ecfdf5",
                              color: "#047857",
                              border: "1px solid #a7f3d0",
                              display: "inline-block",
                              marginTop: "3px",
                            }}
                            title={`Custom Shift: ${row.shift_start_time || "10:00"} - ${row.shift_end_time || "18:00"}`}
                          >
                            ⏱️ Shift {row.shift_start_time || "10:00"} - {row.shift_end_time || "18:00"}
                          </span>
                        )}
                      </td>
                      <td style={{ padding: "14px 18px" }}>
                        <div style={{ fontWeight: "600", color: "#334155" }}>{row.department_name || "General"}</div>
                        <div style={{ fontSize: "12px", color: "#64748b" }}>{row.designation || row.role}</div>
                      </td>
                      <td style={{ padding: "14px 18px", color: "#475569" }}>
                        {new Date(row.date).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                      </td>
                      <td style={{ padding: "14px 18px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                          <span style={{ color: "#166534", fontWeight: "700", fontSize: "14px" }}>{checkIn}</span>
                          {row.check_in_time && (() => {
                            const lateInfo = calculateLateArrival(row.check_in_time, row);
                            if (!lateInfo) return null;
                            if (lateInfo.isLate) {
                              return (
                                <span
                                  title={`Shift: ${lateInfo.shiftLabel} • Expected by ${lateInfo.expectedLabel}`}
                                  style={{
                                    fontSize: "11px",
                                    fontWeight: "700",
                                    padding: "2px 7px",
                                    borderRadius: "6px",
                                    background: "#fef3c7",
                                    color: "#b45309",
                                    border: "1px solid #fde68a",
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: "3px",
                                  }}
                                >
                                  ⚠️ Late by {lateInfo.formattedLate}
                                </span>
                              );
                            }
                            return (
                              <span
                                title={`On time • ${lateInfo.shiftLabel}`}
                                style={{
                                  fontSize: "10.5px",
                                  fontWeight: "600",
                                  padding: "2px 6px",
                                  borderRadius: "6px",
                                  background: "#f0fdf4",
                                  color: "#16a34a",
                                  border: "1px solid #bbf7d0",
                                }}
                              >
                                ✓ On Time
                              </span>
                            );
                          })()}
                        </div>
                        {isSuperAdmin && row.check_in_location && (
                          <div style={{ fontSize: "12px", color: "#475569", marginTop: "4px", display: "flex", alignItems: "center", gap: "4px" }}>
                            <MapPin size={12} style={{ color: "#2563eb", flexShrink: 0 }} />
                            <span style={{ maxWidth: "200px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={row.check_in_location}>
                              {row.check_in_location}
                            </span>
                          </div>
                        )}
                        {isSuperAdmin && row.check_in_lat && row.check_in_lng && (
                          <a
                            href={`https://maps.google.com/?q=${row.check_in_lat},${row.check_in_lng}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ fontSize: "11px", color: "#2563eb", fontWeight: "600", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: "3px", marginTop: "3px" }}
                          >
                            📍 View Map <ExternalLink size={10} />
                          </a>
                        )}
                      </td>
                      <td style={{ padding: "14px 18px" }}>
                        <div style={{ color: "#9a3412", fontWeight: "700", fontSize: "14px" }}>{checkOut}</div>
                        {isSuperAdmin && row.check_out_location && (
                          <div style={{ fontSize: "12px", color: "#475569", marginTop: "4px", display: "flex", alignItems: "center", gap: "4px" }}>
                            <MapPin size={12} style={{ color: "#ea580c", flexShrink: 0 }} />
                            <span style={{ maxWidth: "200px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={row.check_out_location}>
                              {row.check_out_location}
                            </span>
                          </div>
                        )}
                        {isSuperAdmin && row.check_out_lat && row.check_out_lng && (
                          <a
                            href={`https://maps.google.com/?q=${row.check_out_lat},${row.check_out_lng}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ fontSize: "11px", color: "#ea580c", fontWeight: "600", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: "3px", marginTop: "3px" }}
                          >
                            📍 View Map <ExternalLink size={10} />
                          </a>
                        )}
                      </td>
                      <td style={{ padding: "14px 18px" }}>
                        {(() => {
                          const isActive = Boolean(row.check_in_time && !row.check_out_time);
                          let totalMinutes = 0;
                          if (isActive && row.check_in_time) {
                            const diff = Math.max(0, Date.now() - new Date(row.check_in_time).getTime());
                            totalMinutes = Math.floor(diff / 60000);
                          } else {
                            const hoursNum = Number(row.live_hours ?? row.total_hours ?? 0);
                            totalMinutes = Math.round(hoursNum * 60);
                          }

                          if (!row.check_in_time) {
                            return <span style={{ color: "#94a3b8", fontWeight: "600", fontSize: "13px" }}>--</span>;
                          }

                          const h = Math.floor(totalMinutes / 60);
                          const m = totalMinutes % 60;
                          const formattedDuration = h > 0 ? `${h}h ${m}m` : `${m}m`;
                          const decimalHours = (totalMinutes / 60).toFixed(2);

                          return (
                            <div style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                              <span
                                title={`${decimalHours} decimal hrs`}
                                style={{
                                  fontWeight: "700",
                                  color: isActive ? "#15803d" : "#2563eb",
                                  background: isActive ? "#dcfce7" : "#eff6ff",
                                  padding: "4px 8px",
                                  borderRadius: "6px",
                                  fontSize: "13px",
                                }}
                              >
                                {formattedDuration}
                              </span>
                              {isActive && (
                                <span
                                  style={{
                                    fontSize: "10.5px",
                                    fontWeight: "700",
                                    color: "#16a34a",
                                    background: "#f0fdf4",
                                    border: "1px solid #bbf7d0",
                                    padding: "2px 6px",
                                    borderRadius: "10px",
                                  }}
                                  title="Shift currently in progress"
                                >
                                  ● Active
                                </span>
                              )}
                            </div>
                          );
                        })()}
                      </td>
                      <td style={{ padding: "14px 18px" }}>
                        {(() => {
                          const upperStatus = String(row.status || "").toUpperCase();
                          const isWfh =
                            String(row.work_mode || "").toUpperCase() === "WFH" ||
                            row.verification_method === "WFH" ||
                            String(row.check_in_location || "").includes("Work From Home");
                          const isWeekOff = upperStatus === "WEEK_OFF" || upperStatus === "OFF";
                          const isOnLeave = upperStatus === "ON_LEAVE" || upperStatus === "LEAVE";
                          const lateInfo = row.check_in_time ? calculateLateArrival(row.check_in_time) : null;
                          const isLate = !isWfh && (row.status === "LATE" || (lateInfo && lateInfo.isLate));
                          const isPresent = !isWeekOff && !isOnLeave && (isWfh || row.status === "PRESENT" || (!isLate && row.check_in_time));

                          let bg = "#fee2e2";
                          let color = "#b91c1c";
                          let border = "1px solid #fecaca";
                          let text = row.status || "ABSENT";

                          if (isWfh) {
                            bg = "#eff6ff";
                            color = "#1d4ed8";
                            border = "1px solid #bfdbfe";
                            text = "PRESENT (WFH)";
                          } else if (isWeekOff) {
                            bg = "#e0f2fe";
                            color = "#0369a1";
                            border = "1px solid #bae6fd";
                            text = "WEEK OFF";
                          } else if (isOnLeave) {
                            bg = "#fef9c3";
                            color = "#a16207";
                            border = "1px solid #fde047";
                            text = "ON LEAVE";
                          } else if (isLate) {
                            bg = "#fef3c7";
                            color = "#b45309";
                            border = "1px solid #fde68a";
                            text = lateInfo?.formattedLate ? `LATE (+${lateInfo.formattedLate})` : "LATE";
                          } else if (isPresent) {
                            bg = "#dcfce7";
                            color = "#15803d";
                            border = "1px solid #bbf7d0";
                            text = "PRESENT";
                          } else if (row.status === "HALF_DAY") {
                            bg = "#ede9fe";
                            color = "#6d28d9";
                            border = "1px solid #ddd6fe";
                            text = "HALF DAY";
                          }

                          return (
                            <span
                              style={{
                                fontSize: "12px",
                                fontWeight: "700",
                                padding: "4px 10px",
                                borderRadius: "12px",
                                background: bg,
                                color: color,
                                border,
                                display: "inline-block",
                                whiteSpace: "nowrap",
                              }}
                            >
                              {text}
                            </span>
                          );
                        })()}
                      </td>
                       <td style={{ padding: "14px 18px", textAlign: "right" }}>
                        <div style={{ display: "inline-flex", alignItems: "center", gap: "8px", flexWrap: "wrap", justifyContent: "flex-end" }}>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingRecord(row);
                              const isRowWfh =
                                String(row.work_mode || "").toUpperCase() === "WFH" ||
                                row.verification_method === "WFH" ||
                                String(row.check_in_location || "").includes("Work From Home");
                              setDefaultModalWorkMode(isRowWfh ? "WFH" : "OFFICE");
                              setShowEditModal(true);
                            }}
                            title={row.check_in_time ? "Edit Check-In / Check-Out Time & Status" : "Mark Attendance for Employee"}
                            style={{
                              background: row.check_in_time ? "#eff6ff" : "#2563eb",
                              color: row.check_in_time ? "#1d4ed8" : "#ffffff",
                              border: row.check_in_time ? "1px solid #bfdbfe" : "1px solid #2563eb",
                              padding: "6px 12px",
                              borderRadius: "8px",
                              fontSize: "12px",
                              fontWeight: "700",
                              cursor: "pointer",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "5px",
                            }}
                          >
                            {row.check_in_time ? (
                              <>
                                <Edit3 size={13} /> Edit Time
                              </>
                            ) : (
                              <>
                                <UserCheck size={13} /> Mark Attendance
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleResetBiometric(row.employee_id, row.employee_name)}
                            disabled={resettingId === row.employee_id}
                            title="Reset Biometric Lock for Employee"
                            style={{
                              background: "#fff1f2",
                              color: "#e11d48",
                              border: "1px solid #fecdd3",
                              padding: "6px 12px",
                              borderRadius: "8px",
                              fontSize: "12px",
                              fontWeight: "600",
                              cursor: "pointer",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "5px",
                            }}
                          >
                            <RotateCcw size={13} className={resettingId === row.employee_id ? "spin" : ""} />
                            Reset Biometric
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {!loading && reports.length > 0 && (
          <nav
            aria-label="Attendance report pages"
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "12px",
              padding: "12px 16px",
              borderTop: "1px solid #e2e8f0",
            }}
          >
            <span style={{ color: "#64748b", fontSize: "13px" }}>
              Showing {(pagination.page - 1) * 15 + 1}-
              {Math.min(pagination.page * 15, pagination.totalRecords)} of {pagination.totalRecords} employees
            </span>
            <div style={{ display: "flex", gap: "8px" }}>
              <button
                type="button"
                onClick={() =>
                  setPagination((current) => ({ ...current, page: Math.max(1, current.page - 1) }))
                }
                disabled={pagination.page <= 1}
                style={{
                  padding: "7px 12px",
                  border: "1px solid #cbd5e1",
                  borderRadius: "7px",
                  background: pagination.page <= 1 ? "#f1f5f9" : "#fff",
                  color: pagination.page <= 1 ? "#94a3b8" : "#334155",
                  cursor: pagination.page <= 1 ? "not-allowed" : "pointer",
                }}
              >
                Previous
              </button>
              <span style={{ alignSelf: "center", color: "#475569", fontSize: "13px" }}>
                Page {pagination.page} of {pagination.totalPages}
              </span>
              <button
                type="button"
                onClick={() =>
                  setPagination((current) => ({
                    ...current,
                    page: Math.min(current.totalPages, current.page + 1),
                  }))
                }
                disabled={pagination.page >= pagination.totalPages}
                style={{
                  padding: "7px 12px",
                  border: "1px solid #cbd5e1",
                  borderRadius: "7px",
                  background: pagination.page >= pagination.totalPages ? "#f1f5f9" : "#fff",
                  color: pagination.page >= pagination.totalPages ? "#94a3b8" : "#334155",
                  cursor: pagination.page >= pagination.totalPages ? "not-allowed" : "pointer",
                }}
              >
                Next
              </button>
            </div>
          </nav>
        )}
      </div>
    </>
      )}

      {/* HR Mark / Edit Attendance Modal */}
      <HRAttendanceEditModal
        isOpen={showEditModal}
        onClose={() => {
          setShowEditModal(false);
          setEditingRecord(null);
        }}
        onSaved={async () => {
          await fetchReports();
          await fetchEmployeeAttendance();
        }}
        initialRecord={editingRecord}
        employeesList={employees}
        employeesLoading={employeesLoading}
        defaultWorkMode={defaultModalWorkMode}
      />
    </div>
  );
};

export default AttendanceReports;
