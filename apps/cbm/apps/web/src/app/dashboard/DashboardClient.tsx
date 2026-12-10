"use client";

import { deleteProject as deleteLocalProject, listProjects, saveProject, type LocalProject } from "@/lib/product-db";
import { useEffect, useState } from "react";
import { useLocale } from "@/components/shell/locale";
import { projectMatchesSearch } from "@/lib/project-tags";
import { getGuestShareOwnerKey } from "@/lib/guest-share-owner";

type User = { id: string; email: string };
type Access = { plan: string; webProActive: boolean; cloudProjects: number; cloudProjectLimit: number; desktopInstallations: number };
type CloudProject = Omit<LocalProject, "payload">;
type OwnedShare = { token: string; createdAt: number; expiresAt?: number };

export function DashboardClient() {
  const { t, td, locale  } = useLocale();
  const [localProjects, setLocalProjects] = useState<LocalProject[]>([]);
  const [cloudProjects, setCloudProjects] = useState<CloudProject[]>([]);
  const [shares, setShares] = useState<OwnedShare[]>([]);
  const [configured, setConfigured] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [access, setAccess] = useState<Access | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [registering, setRegistering] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [tagDrafts, setTagDrafts] = useState<Record<string, string>>({});
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [deletingProjectId, setDeletingProjectId] = useState<string | null>(null);

  async function refreshCloud() {
    const response = await fetch("/api/projects", { cache: "no-store" });
    if (!response.ok) throw new Error("dashboard.syncError");
    const data = await response.json() as { projects?: CloudProject[] };
    setCloudProjects(data.projects ?? []);
    const shareResponse = await fetch("/api/share", { cache: "no-store" });
    if (shareResponse.ok) setShares((await shareResponse.json() as { shares?: OwnedShare[] }).shares ?? []);
  }

  async function refreshAccess() {
    const response = await fetch("/api/billing/access", { cache: "no-store" });
    if (!response.ok) throw new Error("ACCESS_STATUS_UNAVAILABLE");
    setAccess(await response.json() as Access);
  }

  useEffect(() => {
    let active = true;
    void Promise.all([
      listProjects(),
      fetch("/api/auth", { cache: "no-store" }).then(async (response) => ({ ok: response.ok, data: await response.json() as { configured?: boolean; user?: User | null } })),
    ]).then(async ([local, auth]) => {
      if (!active) return;
      setLocalProjects(local);
      setConfigured(auth.data.configured === true);
      setUser(auth.data.user ?? null);
      if (!auth.ok) setError("account.unavailable");
      if (auth.data.user) await Promise.all([refreshCloud(), refreshAccess()]);
      else {
        const ownerKey = getGuestShareOwnerKey();
        const response = await fetch("/api/share", { cache: "no-store", headers: ownerKey ? { "x-share-owner-key": ownerKey } : {} });
        if (response.ok) setShares((await response.json() as { shares?: OwnedShare[] }).shares ?? []);
      }
    }).catch(() => { if (active) setError("dashboard.readError"); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [t]);

  async function accountAction(action: "login" | "register") {
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/auth", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, email, password }) });
      const data = await response.json() as { user?: User; error?: string };
      if (!response.ok || !data.user) {
        const key = data.error === "AUTH_RATE_LIMITED" ? "account.rateLimited" : data.error === "AUTH_INVALID_CREDENTIALS" ? "account.invalidLogin" : data.error === "INVALID_CREDENTIALS_FORMAT" ? "account.invalidFormat" : "account.unavailable";
        throw new Error(key);
      }
      setUser(data.user); setShares([]); setPassword(""); setMessage(action === "register" ? "account.registered" : "account.loggedIn");
      await Promise.all([refreshCloud(), refreshAccess()]);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "account.unavailable"); }
    finally { setBusy(false); }
  }

  async function logout() {
    setBusy(true); setError("");
    try { await fetch("/api/auth", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "logout" }) }); setUser(null); setAccess(null); setCloudProjects([]);
      const ownerKey = getGuestShareOwnerKey();
      const response = await fetch("/api/share", { cache: "no-store", headers: ownerKey ? { "x-share-owner-key": ownerKey } : {} });
      if (response.ok) setShares((await response.json() as { shares?: OwnedShare[] }).shares ?? []);
      setMessage("account.loggedOut"); }
    catch { setError("account.unavailable"); }
    finally { setBusy(false); }
  }

  async function syncLocalProjects() {
    if (!user) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const cloudResponse = await fetch("/api/projects", { cache: "no-store" });
      if (!cloudResponse.ok) throw new Error(cloudResponse.status === 401 ? "account.loginAgain" : "dashboard.syncError");
      const cloudData = await cloudResponse.json() as { projects?: CloudProject[] };
      const cloudById = new Map((cloudData.projects ?? []).map((project) => [project.id, project]));
      let keptNewerCloudProjects = false;
      for (const project of localProjects) {
        const cloudProject = cloudById.get(project.id);
        if (cloudProject && cloudProject.updatedAt >= project.updatedAt) {
          keptNewerCloudProjects = true;
          continue;
        }
        const response = await fetch("/api/projects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(project) });
        if (response.status === 409) {
          keptNewerCloudProjects = true;
          continue;
        }
        if (!response.ok) {
          const failure = await response.json().catch(() => ({})) as { error?: string };
          throw new Error(failure.error === "CLOUD_PROJECT_LIMIT" ? "CLOUD_PROJECT_LIMIT" : response.status === 401 ? "account.loginAgain" : "dashboard.syncError");
        }
      }
      await refreshCloud(); setMessage(keptNewerCloudProjects ? "dashboard.syncedKeepingNewerCloud" : "dashboard.synced");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "dashboard.syncError"); }
    finally { setBusy(false); }
  }

  async function downloadCloudProject(project: CloudProject) {
    if (localProjects.some((local) => local.id === project.id)) return;
    setDownloadingId(project.id); setError(""); setMessage("");
    try {
      const response = await fetch(`/api/projects/${encodeURIComponent(project.id)}`, { cache: "no-store" });
      if (!response.ok) throw new Error(response.status === 401 ? "account.loginAgain" : "dashboard.downloadError");
      const data = await response.json() as { project?: Partial<LocalProject> };
      const downloaded = data.project;
      if (!downloaded || downloaded.id !== project.id || typeof downloaded.name !== "string" || !Array.isArray(downloaded.tags) || typeof downloaded.payload !== "string" || downloaded.payload.length > 2 * 1024 * 1024) throw new Error("dashboard.downloadError");
      const local: LocalProject = {
        id: downloaded.id,
        name: downloaded.name,
        tags: downloaded.tags.filter((tag): tag is string => typeof tag === "string").slice(0, 20),
        customer: typeof downloaded.customer === "string" ? downloaded.customer : undefined,
        updatedAt: downloaded.updatedAt ?? project.updatedAt,
        payload: downloaded.payload,
      };
      await saveProject(local);
      setLocalProjects((current) => [local, ...current.filter((item) => item.id !== local.id)].sort((a, b) => b.updatedAt - a.updatedAt));
      setMessage("dashboard.downloaded");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "dashboard.downloadError"); }
    finally { setDownloadingId(null); }
  }

  function confirmProjectDelete(project: LocalProject | CloudProject) {
    return window.confirm(t("dashboard.deleteProjectConfirm").replace("{name}", project.name));
  }

  async function deleteCloud(project: CloudProject) {
    if (!confirmProjectDelete(project)) return;
    setDeletingProjectId(`cloud:${project.id}`); setError(""); setMessage("");
    try {
      const response = await fetch(`/api/projects/${encodeURIComponent(project.id)}`, { method: "DELETE" });
      if (!response.ok) throw new Error(response.status === 401 ? "account.loginAgain" : "dashboard.deleteProjectError");
      setCloudProjects((current) => current.filter((item) => item.id !== project.id));
      setMessage("dashboard.projectDeleted");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "dashboard.deleteProjectError"); }
    finally { setDeletingProjectId(null); }
  }

  async function deleteLocal(project: LocalProject) {
    if (!confirmProjectDelete(project)) return;
    setDeletingProjectId(`local:${project.id}`); setError(""); setMessage("");
    try {
      await deleteLocalProject(project.id);
      setLocalProjects((current) => current.filter((item) => item.id !== project.id));
      setMessage("dashboard.projectDeleted");
    } catch { setError("dashboard.deleteProjectError"); }
    finally { setDeletingProjectId(null); }
  }

  const matches = (project: Pick<LocalProject, "name" | "tags" | "customer">) => projectMatchesSearch(project, search, locale);
  const visibleLocalProjects = localProjects.filter(matches);
  const visibleCloudProjects = cloudProjects.filter(matches);

  async function addTag(project: LocalProject) {
    const draft = (tagDrafts[project.id] ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
    if (!draft || project.tags.some((tag) => tag.toLocaleLowerCase() === draft.toLocaleLowerCase()) || project.tags.length >= 20) return;
    const updated = { ...project, tags: [...project.tags, draft], updatedAt: Date.now() };
    await saveProject(updated);
    setLocalProjects((current) => current.map((item) => item.id === project.id ? updated : item));
    setTagDrafts((current) => ({ ...current, [project.id]: "" }));
  }

  async function removeTag(project: LocalProject, tagToRemove: string) {
    const updated = { ...project, tags: project.tags.filter((tag) => tag !== tagToRemove), updatedAt: Date.now() };
    await saveProject(updated);
    setLocalProjects((current) => current.map((item) => item.id === project.id ? updated : item));
  }

  async function changeCloudTags(project: CloudProject, nextTags: string[]) {
    setError("");
    try {
      const response = await fetch(`/api/projects/${encodeURIComponent(project.id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tags: nextTags }) });
      if (!response.ok) throw new Error(response.status === 401 ? "account.loginAgain" : "dashboard.tagSaveError");
      setCloudProjects((current) => current.map((item) => item.id === project.id ? { ...item, tags: nextTags, updatedAt: Date.now() } : item));
      return true;
    } catch (cause) { setError(cause instanceof Error ? cause.message : "dashboard.tagSaveError"); return false; }
  }

  async function addCloudTag(project: CloudProject) {
    const draft = (tagDrafts[`cloud:${project.id}`] ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
    if (!draft || project.tags.some((tag) => tag.toLocaleLowerCase() === draft.toLocaleLowerCase()) || project.tags.length >= 20) return;
    if (await changeCloudTags(project, [...project.tags, draft])) setTagDrafts((current) => ({ ...current, [`cloud:${project.id}`]: "" }));
  }

  async function revokeShare(token: string) {
    setBusy(true); setError("");
    try {
      const ownerKey = user ? null : getGuestShareOwnerKey();
      const response = await fetch(`/api/share/${encodeURIComponent(token)}`, { method: "DELETE", headers: ownerKey ? { "x-share-owner-key": ownerKey } : {} });
      if (!response.ok) throw new Error("dashboard.shareRevokeError");
      setShares((current) => current.filter((share) => share.token !== token)); setMessage("dashboard.shareRevoked");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "dashboard.shareRevokeError"); }
    finally { setBusy(false); }
  }

  return (
    <>
      <h1 className="page-title">{t("dashboard.title")}</h1>
      <section className="card mt-4 p-4">
        <h2 className="font-semibold">{t("account.title")}</h2>
        {!configured ? <p className="mt-2 text-sm text-slate-600">{t("account.notConfigured")}</p> : user ? <>
          <p className="mt-2 text-sm">{t("account.signedIn")}: <strong>{user.email}</strong></p>
          {access ? <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-y border-slate-200 py-3 text-sm"><span>{locale.startsWith("es") ? "Plan" : "Plan"}: <strong>{access.webProActive ? "Web Pro" : access.desktopInstallations > 0 ? "Desktop + Web Free" : "Web Free"}</strong></span><span>{locale.startsWith("es") ? "Proyectos en nube" : "Cloud projects"}: <strong>{access.cloudProjects}/{access.cloudProjectLimit}</strong></span><span>{locale.startsWith("es") ? "Instalaciones Desktop" : "Desktop installations"}: <strong>{access.desktopInstallations}</strong></span><button type="button" className="text-sm font-semibold underline underline-offset-4" onClick={() => void refreshAccess().catch(() => setError("ACCESS_STATUS_UNAVAILABLE"))}>{locale.startsWith("es") ? "Actualizar acceso" : "Refresh access"}</button></div> : null}
          <div className="mt-3 flex flex-wrap gap-2"><button className="btn btn-ghost" type="button" disabled={busy} onClick={() => void logout()}>{t("account.logout")}</button><button className="btn btn-primary" type="button" disabled={busy || localProjects.length === 0} onClick={() => void syncLocalProjects()}>{t("dashboard.syncLocal")} ({localProjects.length})</button></div>
        </> : <>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <label className="form-field">{t("account.email")}<input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
            <label className="form-field">{t("account.password")}<input type="password" autoComplete={registering ? "new-password" : "current-password"} minLength={12} maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} /><span className="text-xs text-slate-500">{t("account.passwordHint")}</span></label>
          </div>
          <div className="mt-3 flex flex-wrap gap-2"><button className="btn btn-primary" type="button" disabled={busy} onClick={() => void accountAction(registering ? "register" : "login")}>{t(registering ? "account.register" : "account.login")}</button><button className="btn btn-ghost" type="button" onClick={() => setRegistering((value) => !value)}>{t(registering ? "account.switchLogin" : "account.switchRegister")}</button></div>
        </>}
        {error ? <p className="mt-3 text-sm text-red-700" role="alert">{error === "CLOUD_PROJECT_LIMIT" ? (locale.startsWith("es") ? "Tu plan gratuito permite 10 proyectos en la nube. Mejora a Web Pro para guardar hasta 200." : "Free includes 10 cloud projects. Upgrade to Web Pro for up to 200.") : td(error)}</p> : null}
        {message ? <p className="mt-3 text-sm text-green-700" role="status">{td(message)}</p> : null}
      </section>
      <h2 className="mt-6 font-semibold">{t("dashboard.savedTitle")}</h2>
      <p className="mt-2 text-sm text-slate-600">{t("dashboard.explanation")}</p>
      {loading ? <p className="mt-3 text-sm text-slate-600">{t("dashboard.loading")}</p> : null}
      {!loading && localProjects.length === 0 && cloudProjects.length === 0 ? <p className="mt-3 text-sm text-slate-600">{t("dashboard.empty")}</p> : null}
      <label className="form-field mt-4">{t("dashboard.search")}<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("dashboard.searchHint")} /></label>
      <h3 className="mt-5 text-sm font-semibold">{t("dashboard.cloudProjects")}</h3>
      <ul className="mt-2 space-y-2">{visibleCloudProjects.map((project) => { const onDevice = localProjects.some((local) => local.id === project.id); return <li key={`cloud-${project.id}`} className="card flex flex-col gap-3 p-4"><div className="flex flex-wrap items-center justify-between gap-3"><span>{project.name} · {new Date(project.updatedAt).toLocaleString(locale)}</span><div className="flex flex-wrap gap-2"><button type="button" className="btn btn-ghost" disabled={onDevice || downloadingId !== null} onClick={() => void downloadCloudProject(project)}>{onDevice ? t("dashboard.onDevice") : downloadingId === project.id ? t("dashboard.downloading") : t("dashboard.downloadCloud")}</button><button type="button" className="btn btn-primary" onClick={() => { window.location.href = `/planner?project=${encodeURIComponent(project.id)}`; }}>{t("dashboard.open")}</button><button type="button" className="btn btn-ghost text-red-700" disabled={deletingProjectId !== null} onClick={() => void deleteCloud(project)}>{deletingProjectId === `cloud:${project.id}` ? t("dashboard.deletingProject") : t("dashboard.deleteCloudProject")}</button></div></div><div className="flex flex-wrap items-center gap-2">{project.tags.map((tag) => <span key={tag} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-1 text-xs">{tag}<button type="button" aria-label={`${t("dashboard.removeTag")} ${tag}`} onClick={() => void changeCloudTags(project, project.tags.filter((item) => item !== tag))} className="font-bold text-slate-500 hover:text-red-600">×</button></span>)}<form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); void addCloudTag(project); }}><input className="w-40 rounded-md border border-slate-300 px-2 py-1 text-sm" aria-label={t("dashboard.addTag")} maxLength={40} value={tagDrafts[`cloud:${project.id}`] ?? ""} onChange={(event) => setTagDrafts((current) => ({ ...current, [`cloud:${project.id}`]: event.target.value }))} placeholder={t("dashboard.addTag")} /><button className="btn btn-ghost" type="submit" disabled={project.tags.length >= 20}>{t("dashboard.addTag")}</button></form></div></li>; })}</ul>
      {visibleCloudProjects.length === 0 && cloudProjects.length > 0 ? <p className="mt-2 text-sm text-slate-500">{t("dashboard.noMatches")}</p> : null}
      <h3 className="mt-5 text-sm font-semibold">{t("dashboard.localProjects")}</h3>
      <ul className="mt-2 space-y-2">{visibleLocalProjects.map((project) => <li key={`local-${project.id}`} className="card flex flex-col gap-3 p-4"><div className="flex flex-wrap items-center justify-between gap-3"><span>{project.name} · {new Date(project.updatedAt).toLocaleString(locale)}</span><div className="flex flex-wrap gap-2"><button type="button" className="btn btn-primary" onClick={() => { window.location.href = `/planner?project=${encodeURIComponent(project.id)}`; }}>{t("dashboard.open")}</button><button type="button" className="btn btn-ghost text-red-700" disabled={deletingProjectId !== null} onClick={() => void deleteLocal(project)}>{deletingProjectId === `local:${project.id}` ? t("dashboard.deletingProject") : t("dashboard.deleteLocalProject")}</button></div></div><div className="flex flex-wrap items-center gap-2">{project.tags.map((tag) => <span key={tag} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-1 text-xs">{tag}<button type="button" aria-label={`${t("dashboard.removeTag")} ${tag}`} onClick={() => void removeTag(project, tag)} className="font-bold text-slate-500 hover:text-red-600">×</button></span>)}<form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); void addTag(project); }}><input className="w-40 rounded-md border border-slate-300 px-2 py-1 text-sm" aria-label={t("dashboard.addTag")} maxLength={40} value={tagDrafts[project.id] ?? ""} onChange={(event) => setTagDrafts((current) => ({ ...current, [project.id]: event.target.value }))} placeholder={t("dashboard.addTag")} /><button className="btn btn-ghost" type="submit" disabled={project.tags.length >= 20}>{t("dashboard.addTag")}</button></form></div></li>)}</ul>
      {visibleLocalProjects.length === 0 && localProjects.length > 0 ? <p className="mt-2 text-sm text-slate-500">{t("dashboard.noMatches")}</p> : null}
      <h3 className="mt-5 text-sm font-semibold">{t("dashboard.activeShares")}</h3>
      {!user ? <p className="mt-1 text-xs text-slate-500">{t("dashboard.guestShareNote")}</p> : null}
      <ul className="mt-2 space-y-2">{shares.map((share) => <li key={share.token} className="card flex flex-wrap items-center justify-between gap-3 p-4"><span>{t("dashboard.shareCreated")}: {new Date(share.createdAt).toLocaleString(locale)} · {t("dashboard.shareExpires")}: {share.expiresAt ? new Date(share.expiresAt).toLocaleString(locale) : "—"}</span><div className="flex gap-2"><a className="btn btn-ghost" href={`/planner/share?token=${share.token}`} target="_blank" rel="noreferrer">{t("dashboard.openShare")}</a><button type="button" className="btn btn-ghost" disabled={busy} onClick={() => void revokeShare(share.token)}>{t("dashboard.revokeShare")}</button></div></li>)}</ul>
    </>
  );
}
