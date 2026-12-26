"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  Check,
  CheckCircle2,
  Compass,
  Edit3,
  Eye,
  EyeOff,
  Loader2,
  Plus,
  Shield,
  Sprout,
  Trash2,
  UserPlus,
  Users,
  X,
  ArrowRightCircle,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/components/AuthContext";
import type { AuthUser, Company } from "@/types/agro";

type AdminTab = "companies" | "users";
type UserRoleOption = "" | "admin" | "user";
type CompanyLinkMode = "" | "new" | "existing";

interface PasswordCheck {
  minLength: boolean;
  hasUpper: boolean;
  hasLower: boolean;
  hasDigit: boolean;
  noSpaces: boolean;
  isValid: boolean;
}

function evaluatePassword(pwd: string): PasswordCheck {
  const minLength = pwd.length >= 8;
  const hasUpper = /[A-ZÁÉÍÓÚÜÑ]/.test(pwd);
  const hasLower = /[a-záéíóúüñ]/.test(pwd);
  const hasDigit = /\d/.test(pwd);
  const noSpaces = pwd.length > 0 && !/\s/.test(pwd);
  return {
    minLength,
    hasUpper,
    hasLower,
    hasDigit,
    noSpaces,
    isValid: minLength && hasUpper && hasLower && hasDigit && noSpaces,
  };
}

export default function AdminPage() {
  const router = useRouter();
  const { user, activeCompany, switchCompany, refreshAuth } = useAuth();

  const [tab, setTab] = useState<AdminTab>("companies");
  const [companies, setCompanies] = useState<Company[]>([]);
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Formulario Empresa (crear / editar)
  const [editingCompanyId, setEditingCompanyId] = useState<number | null>(null);
  const [companyForm, setCompanyForm] = useState({
    name: "",
    nif: "",
    address: "",
    municipality: "",
    province: "",
    postal_code: "",
    phone: "",
    email: "",
    is_active: true,
    enable_crop_studies: false,
    enable_decisions: false,
    seed_demo: false,
  });

  // Formulario Usuario (crear / editar)
  const [editingUserId, setEditingUserId] = useState<number | null>(null);
  const [userFormKey, setUserFormKey] = useState(0);
  const [companyLinkMode, setCompanyLinkMode] = useState<CompanyLinkMode>("");
  const [newUserCompanyName, setNewUserCompanyName] = useState("");
  const [newUserCompanyNif, setNewUserCompanyNif] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [userForm, setUserForm] = useState({
    full_name: "",
    email: "",
    password: "",
    confirm_password: "",
    role: "" as UserRoleOption,
    company_id: "" as string,
    is_active: true,
  });

  async function loadAdminData() {
    setLoading(true);
    try {
      const [cList, uList] = await Promise.all([
        api.adminListCompanies(),
        api.adminListUsers(),
      ]);
      setCompanies(cList);
      setUsers(uList);
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "No se pudieron cargar los datos de administración.",
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (user && user.role !== "admin") {
      router.replace("/");
      return;
    }
    if (user?.role === "admin") {
      loadAdminData();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  function resetCompanyForm() {
    setEditingCompanyId(null);
    setCompanyForm({
      name: "",
      nif: "",
      address: "",
      municipality: "",
      province: "",
      postal_code: "",
      phone: "",
      email: "",
      is_active: true,
      enable_crop_studies: false,
      enable_decisions: false,
      seed_demo: false,
    });
  }

  function startEditCompany(c: Company) {
    setEditingCompanyId(c.id);
    setCompanyForm({
      name: c.name,
      nif: c.nif,
      address: c.address || "",
      municipality: c.municipality || "",
      province: c.province || "",
      postal_code: c.postal_code || "",
      phone: c.phone || "",
      email: c.email || "",
      is_active: c.is_active,
      enable_crop_studies: Boolean(c.enable_crop_studies),
      enable_decisions: Boolean(c.enable_decisions),
      seed_demo: false,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handleToggleCompanyFeature(
    c: Company,
    field: "enable_crop_studies" | "enable_decisions"
  ) {
    setFeedback(null);
    const nextVal = !c[field];
    try {
      await api.adminUpdateCompany(c.id, { [field]: nextVal });
      const label = field === "enable_crop_studies" ? "Cultivos" : "Decisiones";
      setFeedback({
        type: "ok",
        text: `Opción de menú «${label}» ${nextVal ? "habilitada" : "oculta"} para ${c.name}.`,
      });
      await Promise.all([loadAdminData(), refreshAuth()]);
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "No se pudo actualizar la opción de la empresa.",
      });
    }
  }

  async function handleSaveCompany(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    try {
      if (editingCompanyId) {
        await api.adminUpdateCompany(editingCompanyId, {
          name: companyForm.name.trim(),
          nif: companyForm.nif.trim().toUpperCase(),
          address: companyForm.address.trim() || null,
          municipality: companyForm.municipality.trim() || null,
          province: companyForm.province.trim() || null,
          postal_code: companyForm.postal_code.trim() || null,
          phone: companyForm.phone.trim() || null,
          email: companyForm.email.trim() || null,
          is_active: companyForm.is_active,
          enable_crop_studies: companyForm.enable_crop_studies,
          enable_decisions: companyForm.enable_decisions,
        });
        setFeedback({ type: "ok", text: "Empresa actualizada correctamente." });
      } else {
        await api.adminCreateCompany({
          name: companyForm.name.trim(),
          nif: companyForm.nif.trim().toUpperCase(),
          address: companyForm.address.trim() || undefined,
          municipality: companyForm.municipality.trim() || undefined,
          province: companyForm.province.trim() || undefined,
          postal_code: companyForm.postal_code.trim() || undefined,
          phone: companyForm.phone.trim() || undefined,
          email: companyForm.email.trim() || undefined,
          is_active: companyForm.is_active,
          enable_crop_studies: companyForm.enable_crop_studies,
          enable_decisions: companyForm.enable_decisions,
          seed_demo: companyForm.seed_demo,
        });
        setFeedback({
          type: "ok",
          text: "Empresa creada con su espacio de datos totalmente independiente.",
        });
      }
      resetCompanyForm();
      await Promise.all([loadAdminData(), refreshAuth()]);
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "No se pudo guardar la empresa.",
      });
    }
  }

  async function handleDeleteCompany(c: Company) {
    if (
      !window.confirm(
        `¿Seguro que quieres borrar la empresa "${c.name}" (${c.nif}) y TODAS sus parcelas y movimientos? Esta acción no se puede deshacer.`
      )
    ) {
      return;
    }
    try {
      await api.adminDeleteCompany(c.id);
      setFeedback({ type: "ok", text: `Empresa "${c.name}" eliminada.` });
      await Promise.all([loadAdminData(), refreshAuth()]);
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "No se pudo borrar la empresa.",
      });
    }
  }

  function resetUserForm() {
    setEditingUserId(null);
    setCompanyLinkMode("");
    setNewUserCompanyName("");
    setNewUserCompanyNif("");
    setShowPassword(false);
    setShowConfirmPassword(false);
    setUserForm({
      full_name: "",
      email: "",
      password: "",
      confirm_password: "",
      role: "",
      company_id: "",
      is_active: true,
    });
    setUserFormKey((k) => k + 1);
  }

  function startEditUser(u: AuthUser) {
    setEditingUserId(u.id);
    setCompanyLinkMode("existing");
    setNewUserCompanyName("");
    setNewUserCompanyNif("");
    setShowPassword(false);
    setShowConfirmPassword(false);
    setUserForm({
      full_name: u.full_name,
      email: u.email,
      password: "",
      confirm_password: "",
      role: u.role,
      company_id: u.company_id ? String(u.company_id) : "",
      is_active: u.is_active,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const pwdCheck = evaluatePassword(userForm.password);
  const requiresPassword = !editingUserId || userForm.password.length > 0 || userForm.confirm_password.length > 0;
  const passwordsMatch =
    userForm.password.length > 0 && userForm.password === userForm.confirm_password;

  async function handleSaveUser(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);

    const fullName = userForm.full_name.trim();
    const email = userForm.email.trim().toLowerCase();

    if (fullName.length < 2) {
      setFeedback({ type: "err", text: "Introduce el nombre completo del usuario (mínimo 2 caracteres)." });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setFeedback({ type: "err", text: "Introduce un correo electrónico válido." });
      return;
    }
    if (userForm.role !== "admin" && userForm.role !== "user") {
      setFeedback({ type: "err", text: "Selecciona el rol del usuario." });
      return;
    }

    if (requiresPassword) {
      if (!pwdCheck.isValid) {
        setFeedback({
          type: "err",
          text: "La contraseña debe tener al menos 8 caracteres, una mayúscula, una minúscula, un número y sin espacios.",
        });
        return;
      }
      if (!passwordsMatch) {
        setFeedback({
          type: "err",
          text: "Las dos contraseñas no coinciden. Revísalas antes de guardar.",
        });
        return;
      }
    }

    if (!editingUserId && userForm.role === "user") {
      if (!companyLinkMode) {
        setFeedback({
          type: "err",
          text: "Indica si quieres crear una empresa nueva o vincular el usuario a una empresa existente.",
        });
        return;
      }
      if (companyLinkMode === "new" && (!newUserCompanyName.trim() || !newUserCompanyNif.trim())) {
        setFeedback({
          type: "err",
          text: "Indica el Nombre y el NIF de la nueva empresa independiente para este usuario.",
        });
        return;
      }
      if (companyLinkMode === "existing" && !userForm.company_id) {
        setFeedback({
          type: "err",
          text: "Selecciona una empresa existente para vincular al usuario.",
        });
        return;
      }
    }

    if (editingUserId && userForm.role === "user" && !userForm.company_id) {
      setFeedback({
        type: "err",
        text: "Un usuario estándar debe permanecer vinculado a una empresa.",
      });
      return;
    }

    try {
      let cid: number | null = userForm.company_id ? Number(userForm.company_id) : null;

      // Si estamos dando de alta un usuario con empresa nueva independiente, crearla en blanco primero
      if (!editingUserId && userForm.role === "user" && companyLinkMode === "new") {
        const createdCompany = await api.adminCreateCompany({
          name: newUserCompanyName.trim(),
          nif: newUserCompanyNif.trim().toUpperCase(),
          is_active: true,
          seed_demo: false,
        });
        cid = createdCompany.id;
      }

      if (editingUserId) {
        await api.adminUpdateUser(editingUserId, {
          full_name: fullName,
          email,
          password: userForm.password || undefined,
          role: userForm.role,
          company_id: cid,
          is_active: userForm.is_active,
        });
        setFeedback({ type: "ok", text: "Usuario actualizado correctamente." });
      } else {
        await api.adminCreateUser({
          full_name: fullName,
          email,
          password: userForm.password,
          role: userForm.role,
          company_id: cid,
          is_active: userForm.is_active,
        });
        setFeedback({
          type: "ok",
          text:
            userForm.role === "admin"
              ? "Usuario administrador dado de alta correctamente."
              : "Usuario dado de alta correctamente con su empresa aislada.",
        });
      }
      resetUserForm();
      await Promise.all([loadAdminData(), refreshAuth()]);
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "No se pudo guardar el usuario.",
      });
    }
  }

  async function handleDeleteUser(u: AuthUser) {
    if (!window.confirm(`¿Eliminar el acceso del usuario "${u.full_name}" (${u.email})?`)) {
      return;
    }
    try {
      await api.adminDeleteUser(u.id);
      setFeedback({ type: "ok", text: `Usuario "${u.full_name}" eliminado.` });
      await loadAdminData();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "No se pudo eliminar el usuario.",
      });
    }
  }

  if (!user || user.role !== "admin") {
    return null;
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-wider text-[#4A1942] flex items-center gap-1.5">
            <Shield className="w-4 h-4" />
            Panel de Administración Multi-Empresa
          </p>
          <h2 className="text-3xl font-black text-stone-950 mt-0.5">
            Empresas y Usuarios
          </h2>
          <p className="text-base text-stone-700 font-semibold">
            Crea empresas independientes y vincula usuarios a cada una. Ningún usuario puede ver ni modificar datos de otra empresa.
          </p>
        </div>

        <div className="inline-flex rounded-2xl border-2 border-[#DFD6CC] bg-white p-1 shrink-0">
          <button
            type="button"
            onClick={() => setTab("companies")}
            className={`min-h-[44px] px-4 rounded-xl font-extrabold text-sm inline-flex items-center gap-2 cursor-pointer ${
              tab === "companies"
                ? "bg-[#4A1942] text-white"
                : "text-stone-800 hover:bg-[#F3EFEA]"
            }`}
          >
            <Building2 className="w-4 h-4" />
            Empresas ({companies.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("users");
              if (!editingUserId) resetUserForm();
            }}
            className={`min-h-[44px] px-4 rounded-xl font-extrabold text-sm inline-flex items-center gap-2 cursor-pointer ${
              tab === "users"
                ? "bg-[#4A1942] text-white"
                : "text-stone-800 hover:bg-[#F3EFEA]"
            }`}
          >
            <Users className="w-4 h-4" />
            Usuarios ({users.length})
          </button>
        </div>
      </section>

      {feedback && (
        <div
          className={`rounded-2xl p-4 border-2 font-bold text-sm flex items-center gap-2 ${
            feedback.type === "ok"
              ? "bg-emerald-50 border-[#1E6B43] text-emerald-950"
              : "bg-red-50 border-red-400 text-[#B91C1C]"
          }`}
        >
          {feedback.type === "ok" && <CheckCircle2 className="w-5 h-5 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {loading ? (
        <div className="py-16 flex justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-[#4A1942]" />
        </div>
      ) : tab === "companies" ? (
        <div className="space-y-6">
          {/* Formulario Alta / Edición de Empresa */}
          <form
            onSubmit={handleSaveCompany}
            className="bg-white border-2 border-[#DFD6CC] rounded-3xl p-5 sm:p-6 space-y-4 shadow-sm"
          >
            <h3 className="text-xl font-black text-stone-950 flex items-center gap-2">
              <Plus className="w-5 h-5 text-[#4A1942]" />
              {editingCompanyId ? "Editar empresa" : "Dar de alta nueva empresa"}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-extrabold text-stone-700 mb-1">
                  Nombre / Razón social *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej: Explotaciones Agrarias La Mancha S.L."
                  value={companyForm.name}
                  onChange={(e) => setCompanyForm({ ...companyForm, name: e.target.value })}
                  className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-[#DFD6CC] font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold text-stone-700 mb-1">
                  NIF / CIF *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej: B13456789"
                  value={companyForm.nif}
                  onChange={(e) => setCompanyForm({ ...companyForm, nif: e.target.value })}
                  className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-[#DFD6CC] font-bold uppercase"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-extrabold text-stone-700 mb-1">
                  Dirección
                </label>
                <input
                  type="text"
                  placeholder="Calle, número o polígono"
                  value={companyForm.address}
                  onChange={(e) => setCompanyForm({ ...companyForm, address: e.target.value })}
                  className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-[#DFD6CC] font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold text-stone-700 mb-1">
                  Código postal
                </label>
                <input
                  type="text"
                  placeholder="13210"
                  value={companyForm.postal_code}
                  onChange={(e) => setCompanyForm({ ...companyForm, postal_code: e.target.value })}
                  className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-[#DFD6CC] font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold text-stone-700 mb-1">
                  Municipio / Localidad
                </label>
                <input
                  type="text"
                  placeholder="Villarta de San Juan"
                  value={companyForm.municipality}
                  onChange={(e) => setCompanyForm({ ...companyForm, municipality: e.target.value })}
                  className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-[#DFD6CC] font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold text-stone-700 mb-1">
                  Provincia
                </label>
                <input
                  type="text"
                  placeholder="Ciudad Real"
                  value={companyForm.province}
                  onChange={(e) => setCompanyForm({ ...companyForm, province: e.target.value })}
                  className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-[#DFD6CC] font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold text-stone-700 mb-1">
                  Teléfono
                </label>
                <input
                  type="text"
                  placeholder="600 000 000"
                  value={companyForm.phone}
                  onChange={(e) => setCompanyForm({ ...companyForm, phone: e.target.value })}
                  className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-[#DFD6CC] font-semibold"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-extrabold text-stone-700 mb-1">
                  Correo de contacto de la empresa
                </label>
                <input
                  type="email"
                  placeholder="contacto@empresa.es"
                  value={companyForm.email}
                  onChange={(e) => setCompanyForm({ ...companyForm, email: e.target.value })}
                  className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-[#DFD6CC] font-semibold"
                />
              </div>

              <div className="flex flex-col justify-center gap-2 pt-2">
                <label className="inline-flex items-center gap-2 text-sm font-bold text-stone-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={companyForm.is_active}
                    onChange={(e) => setCompanyForm({ ...companyForm, is_active: e.target.checked })}
                    className="w-5 h-5 accent-[#4A1942]"
                  />
                  Empresa activa
                </label>
                {!editingCompanyId && (
                  <label className="inline-flex items-center gap-2 text-xs font-bold text-stone-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={companyForm.seed_demo}
                      onChange={(e) =>
                        setCompanyForm({ ...companyForm, seed_demo: e.target.checked })
                      }
                      className="w-4 h-4 accent-[#4A1942]"
                    />
                    Precargar parcelas de ejemplo (cultivo)
                  </label>
                )}
              </div>
            </div>

            {/* Módulos avanzados opcionales (ocultos por defecto) */}
            <div className="bg-[#FAF8F5] border-2 border-[#EFEAE3] rounded-2xl p-4 space-y-2">
              <p className="text-xs font-black uppercase tracking-wide text-[#4A1942]">
                Opciones avanzadas del menú (ocultas por defecto)
              </p>
              <p className="text-xs font-semibold text-stone-600">
                Activa solo las que necesite esta empresa para mantener la aplicación sencilla de usar.
              </p>
              <div className="flex flex-wrap gap-4 pt-1">
                <label className="inline-flex items-center gap-2 text-sm font-extrabold text-stone-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={companyForm.enable_crop_studies}
                    onChange={(e) =>
                      setCompanyForm({ ...companyForm, enable_crop_studies: e.target.checked })
                    }
                    className="w-5 h-5 accent-[#1E6B43]"
                  />
                  <Sprout className="w-4 h-4 text-[#1E6B43]" />
                  Mostrar menú «Cultivos» (Estudio de rentabilidad)
                </label>
                <label className="inline-flex items-center gap-2 text-sm font-extrabold text-stone-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={companyForm.enable_decisions}
                    onChange={(e) =>
                      setCompanyForm({ ...companyForm, enable_decisions: e.target.checked })
                    }
                    className="w-5 h-5 accent-[#4A1942]"
                  />
                  <Compass className="w-4 h-4 text-[#4A1942]" />
                  Mostrar menú «Decisiones» (Simuladores)
                </label>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="submit"
                className="min-h-[48px] px-6 rounded-xl bg-[#F2C94C] hover:bg-[#E5B83B] text-[#381132] border-2 border-[#D4A72C] font-black text-sm cursor-pointer"
              >
                {editingCompanyId ? "Guardar cambios" : "Crear empresa"}
              </button>
              {editingCompanyId && (
                <button
                  type="button"
                  onClick={resetCompanyForm}
                  className="min-h-[48px] px-4 rounded-xl border-2 border-[#DFD6CC] font-bold text-sm cursor-pointer"
                >
                  Cancelar edición
                </button>
              )}
            </div>
          </form>

          {/* Listado de Empresas */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {companies.map((c) => {
              const isCurrent = activeCompany?.id === c.id;
              return (
                <div
                  key={c.id}
                  className={`bg-white rounded-2xl p-5 border-2 space-y-3 shadow-sm ${
                    isCurrent ? "border-[#4A1942]" : "border-[#DFD6CC]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-lg font-black text-stone-950">{c.name}</h4>
                        <span className="text-xs font-extrabold px-2 py-0.5 rounded-md bg-[#F3EFEA] text-[#4A1942]">
                          {c.nif}
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-stone-600 mt-1">
                        {[c.address, c.postal_code, c.municipality, c.province]
                          .filter(Boolean)
                          .join(" · ") || "Sin dirección registrada"}
                      </p>
                      {(c.phone || c.email) && (
                        <p className="text-xs font-semibold text-stone-600">
                          {[c.phone, c.email].filter(Boolean).join(" · ")}
                        </p>
                      )}
                    </div>
                    <span
                      className={`text-xs font-extrabold px-2.5 py-1 rounded-full shrink-0 ${
                        c.is_active
                          ? "bg-emerald-100 text-[#1E6B43]"
                          : "bg-red-100 text-[#B91C1C]"
                      }`}
                    >
                      {c.is_active ? "Activa" : "Inactiva"}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 text-xs font-extrabold text-stone-700 pt-1 border-t border-[#EFEAE3]">
                    <span>{c.users_count} usuario(s)</span>
                    <span>·</span>
                    <span>{c.parcels_count} parcela(s)</span>
                    {isCurrent && (
                      <span className="ml-auto text-[#4A1942]">● Viendo ahora</span>
                    )}
                  </div>

                  {/* Activación rápida de menús opcionales por empresa */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleToggleCompanyFeature(c, "enable_crop_studies")}
                      className={`min-h-[34px] px-2.5 rounded-xl border text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                        c.enable_crop_studies
                          ? "bg-emerald-50 border-emerald-400 text-[#1E6B43]"
                          : "bg-stone-100 border-stone-300 text-stone-600 hover:bg-stone-200"
                      }`}
                      title="Pulsa para activar o desactivar el menú Cultivos en esta empresa"
                    >
                      <Sprout className="w-3.5 h-3.5" />
                      Cultivos: {c.enable_crop_studies ? "Visible" : "Oculto"}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleCompanyFeature(c, "enable_decisions")}
                      className={`min-h-[34px] px-2.5 rounded-xl border text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                        c.enable_decisions
                          ? "bg-purple-50 border-[#4A1942]/50 text-[#4A1942]"
                          : "bg-stone-100 border-stone-300 text-stone-600 hover:bg-stone-200"
                      }`}
                      title="Pulsa para activar o desactivar el menú Decisiones en esta empresa"
                    >
                      <Compass className="w-3.5 h-3.5" />
                      Decisiones: {c.enable_decisions ? "Visible" : "Oculto"}
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    {!isCurrent && (
                      <button
                        type="button"
                        onClick={() => switchCompany(c.id)}
                        className="min-h-[40px] px-3 rounded-xl bg-[#4A1942] text-white font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <ArrowRightCircle className="w-4 h-4" />
                        Entrar en esta empresa
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => startEditCompany(c)}
                      className="min-h-[40px] px-3 rounded-xl bg-[#FAF8F5] border border-[#DFD6CC] text-stone-800 font-extrabold text-xs inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteCompany(c)}
                      className="min-h-[40px] px-3 rounded-xl bg-white border border-red-200 text-[#B91C1C] font-extrabold text-xs inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Borrar
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Formulario Alta / Edición de Usuario */}
          <form
            key={editingUserId ? `edit-user-${editingUserId}` : `create-user-${userFormKey}`}
            onSubmit={handleSaveUser}
            autoComplete="off"
            className="bg-white border-2 border-[#DFD6CC] rounded-3xl p-5 sm:p-6 space-y-4 shadow-sm"
          >
            <h3 className="text-xl font-black text-stone-950 flex items-center gap-2">
              <UserPlus className="w-5 h-5 text-[#4A1942]" />
              {editingUserId ? "Editar usuario" : "Dar de alta nuevo usuario"}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-extrabold text-stone-700 mb-1">
                  Nombre completo *
                </label>
                <input
                  type="text"
                  name="agro_user_fullname_new"
                  required
                  autoComplete="off"
                  data-lpignore="true"
                  data-1p-ignore="true"
                  value={userForm.full_name}
                  onChange={(e) => setUserForm({ ...userForm, full_name: e.target.value })}
                  className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-[#DFD6CC] font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold text-stone-700 mb-1">
                  Correo electrónico (acceso) *
                </label>
                <input
                  type="text"
                  inputMode="email"
                  name="agro_user_contact_new"
                  required
                  autoComplete="off"
                  spellCheck={false}
                  data-lpignore="true"
                  data-1p-ignore="true"
                  value={userForm.email}
                  onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
                  className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-[#DFD6CC] font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold text-stone-700 mb-1">Rol *</label>
                <select
                  name="agro_user_role_new"
                  required
                  value={userForm.role}
                  onChange={(e) => {
                    const nextRole = e.target.value as UserRoleOption;
                    setUserForm({ ...userForm, role: nextRole, company_id: "" });
                    if (!editingUserId) setCompanyLinkMode("");
                  }}
                  className="w-full min-h-[46px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white font-bold"
                >
                  <option value="">-- Selecciona un rol --</option>
                  <option value="user">Usuario (solo ve su empresa)</option>
                  <option value="admin">Administrador (gestiona todo)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-extrabold text-stone-700 mb-1">
                  {editingUserId
                    ? "Nueva contraseña (dejar vacía para no cambiar)"
                    : "Contraseña *"}
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    name="agro_user_secret_new"
                    required={!editingUserId}
                    autoComplete="new-password"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    value={userForm.password}
                    onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                    className="w-full min-h-[46px] pl-3.5 pr-11 rounded-xl border-2 border-[#DFD6CC] font-bold"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-stone-600 hover:text-[#4A1942] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-extrabold text-stone-700 mb-1">
                  {editingUserId ? "Repetir nueva contraseña" : "Repetir contraseña *"}
                </label>
                <div className="relative">
                  <input
                    type={showConfirmPassword ? "text" : "password"}
                    name="agro_user_secret_confirm_new"
                    required={requiresPassword}
                    autoComplete="new-password"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    value={userForm.confirm_password}
                    onChange={(e) => setUserForm({ ...userForm, confirm_password: e.target.value })}
                    className={`w-full min-h-[46px] pl-3.5 pr-11 rounded-xl border-2 font-bold ${
                      userForm.confirm_password.length > 0
                        ? passwordsMatch
                          ? "border-[#1E6B43]"
                          : "border-[#B91C1C]"
                        : "border-[#DFD6CC]"
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((v) => !v)}
                    aria-label={showConfirmPassword ? "Ocultar confirmación" : "Mostrar confirmación"}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-stone-600 hover:text-[#4A1942] cursor-pointer"
                  >
                    {showConfirmPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="flex items-center pt-5">
                <label className="inline-flex items-center gap-2 text-sm font-bold text-stone-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={userForm.is_active}
                    onChange={(e) => setUserForm({ ...userForm, is_active: e.target.checked })}
                    className="w-5 h-5 accent-[#4A1942]"
                  />
                  Usuario activo (puede entrar)
                </label>
              </div>

              {/* Reglas mínimas de contraseña y verificación de coincidencia */}
              {(!editingUserId || requiresPassword) && (
                <div className="sm:col-span-2 lg:col-span-3 bg-[#FAF8F5] border-2 border-[#EFEAE3] rounded-2xl p-3.5 space-y-2">
                  <p className="text-xs font-extrabold text-stone-700">
                    Requisitos mínimos de contraseña:
                  </p>
                  <div className="flex flex-wrap gap-2 text-xs font-bold">
                    {[
                      { ok: pwdCheck.minLength, label: "Mínimo 8 caracteres" },
                      { ok: pwdCheck.hasUpper, label: "Una mayúscula (A-Z)" },
                      { ok: pwdCheck.hasLower, label: "Una minúscula (a-z)" },
                      { ok: pwdCheck.hasDigit, label: "Un número (0-9)" },
                      { ok: pwdCheck.noSpaces, label: "Sin espacios" },
                    ].map((rule) => (
                      <span
                        key={rule.label}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border ${
                          rule.ok
                            ? "bg-emerald-50 border-emerald-300 text-[#1E6B43]"
                            : "bg-white border-[#DFD6CC] text-stone-600"
                        }`}
                      >
                        {rule.ok ? <Check className="w-3.5 h-3.5" /> : <X className="w-3.5 h-3.5 opacity-40" />}
                        {rule.label}
                      </span>
                    ))}
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border ${
                        userForm.confirm_password.length === 0
                          ? "bg-white border-[#DFD6CC] text-stone-600"
                          : passwordsMatch
                          ? "bg-emerald-50 border-emerald-300 text-[#1E6B43]"
                          : "bg-red-50 border-red-300 text-[#B91C1C]"
                      }`}
                    >
                      {passwordsMatch ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <X className="w-3.5 h-3.5" />
                      )}
                      {userForm.confirm_password.length === 0
                        ? "Ambas contraseñas deben coincidir"
                        : passwordsMatch
                        ? "Las contraseñas coinciden"
                        : "Las contraseñas no coinciden"}
                    </span>
                  </div>
                </div>
              )}

              {!editingUserId && userForm.role === "user" && (
                <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap gap-2 items-center pt-1">
                  <span className="text-xs font-extrabold text-stone-700 w-full">
                    Empresa para este usuario *
                  </span>
                  <button
                    type="button"
                    onClick={() => setCompanyLinkMode("new")}
                    className={`min-h-[44px] px-4 rounded-xl border-2 text-xs font-extrabold cursor-pointer ${
                      companyLinkMode === "new"
                        ? "bg-[#4A1942] text-white border-[#4A1942]"
                        : "bg-[#FAF8F5] text-stone-800 border-[#DFD6CC]"
                    }`}
                  >
                    Crear empresa nueva en blanco (independiente)
                  </button>
                  <button
                    type="button"
                    onClick={() => setCompanyLinkMode("existing")}
                    className={`min-h-[44px] px-4 rounded-xl border-2 text-xs font-extrabold cursor-pointer ${
                      companyLinkMode === "existing"
                        ? "bg-[#4A1942] text-white border-[#4A1942]"
                        : "bg-[#FAF8F5] text-stone-800 border-[#DFD6CC]"
                    }`}
                  >
                    Vincular a empresa ya existente
                  </button>
                </div>
              )}

              {!editingUserId && userForm.role === "user" && companyLinkMode === "new" && (
                <>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-extrabold text-stone-700 mb-1">
                      Nombre de la nueva empresa independiente *
                    </label>
                    <input
                      type="text"
                      name="agro_new_company_name"
                      required
                      autoComplete="off"
                      value={newUserCompanyName}
                      onChange={(e) => setNewUserCompanyName(e.target.value)}
                      className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-[#4A1942]/50 font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-extrabold text-stone-700 mb-1">
                      NIF / CIF de la nueva empresa *
                    </label>
                    <input
                      type="text"
                      name="agro_new_company_nif"
                      required
                      autoComplete="off"
                      value={newUserCompanyNif}
                      onChange={(e) => setNewUserCompanyNif(e.target.value)}
                      className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-[#4A1942]/50 font-bold uppercase"
                    />
                  </div>
                </>
              )}

              {(editingUserId ||
                userForm.role === "admin" ||
                (userForm.role === "user" && companyLinkMode === "existing")) && (
                <div className="sm:col-span-2">
                  <label className="block text-xs font-extrabold text-stone-700 mb-1">
                    Empresa vinculada {userForm.role === "user" ? "*" : "(opcional)"}
                  </label>
                  <select
                    value={userForm.company_id}
                    onChange={(e) => setUserForm({ ...userForm, company_id: e.target.value })}
                    required={userForm.role === "user"}
                    className="w-full min-h-[46px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white font-bold"
                  >
                    <option value="">-- Elige una empresa --</option>
                    {companies.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.nif}) — {c.users_count} usr / {c.parcels_count} parcelas
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="submit"
                disabled={requiresPassword && (!pwdCheck.isValid || !passwordsMatch)}
                className="min-h-[48px] px-6 rounded-xl bg-[#F2C94C] hover:bg-[#E5B83B] text-[#381132] border-2 border-[#D4A72C] font-black text-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {editingUserId ? "Guardar usuario" : "Dar de alta usuario"}
              </button>
              {editingUserId && (
                <button
                  type="button"
                  onClick={resetUserForm}
                  className="min-h-[48px] px-4 rounded-xl border-2 border-[#DFD6CC] font-bold text-sm cursor-pointer"
                >
                  Cancelar edición
                </button>
              )}
            </div>
          </form>

          {/* Listado de Usuarios */}
          <div className="bg-white border-2 border-[#DFD6CC] rounded-3xl divide-y divide-[#EFEAE3] overflow-hidden shadow-sm">
            {users.map((u) => (
              <div
                key={u.id}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-lg font-black text-stone-950">{u.full_name}</span>
                    <span
                      className={`text-xs font-extrabold px-2.5 py-0.5 rounded-full ${
                        u.role === "admin"
                          ? "bg-[#4A1942] text-white"
                          : "bg-[#F3EFEA] text-stone-800"
                      }`}
                    >
                      {u.role === "admin" ? "Administrador" : "Usuario"}
                    </span>
                    <span
                      className={`text-xs font-extrabold px-2 py-0.5 rounded-full ${
                        u.is_active
                          ? "bg-emerald-100 text-[#1E6B43]"
                          : "bg-red-100 text-[#B91C1C]"
                      }`}
                    >
                      {u.is_active ? "Activo" : "Desactivado"}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-stone-700">{u.email}</p>
                  <p className="text-xs font-extrabold text-[#4A1942]">
                    Empresa vinculada:{" "}
                    {u.company_name
                      ? `${u.company_name} (${u.company_nif})`
                      : "Sin empresa fija (acceso admin)"}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => startEditUser(u)}
                    className="min-h-[42px] px-3.5 rounded-xl bg-[#FAF8F5] border border-[#DFD6CC] text-stone-800 font-extrabold text-xs inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Editar / Vincular
                  </button>
                  {u.id !== user.id && (
                    <button
                      type="button"
                      onClick={() => handleDeleteUser(u)}
                      className="min-h-[42px] px-3.5 rounded-xl bg-white border border-red-200 text-[#B91C1C] font-extrabold text-xs inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Eliminar
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
