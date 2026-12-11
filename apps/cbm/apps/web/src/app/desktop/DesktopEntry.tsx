"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useLocale } from "@/components/shell/locale";

type Session = { user?: { id: string; email: string } | null };
type Access = { desktopInstallations: number; desktopDevicesUsed: number };
type Device = { id: string; name: string; createdAt: number; lastSeenAt: number };
type DeviceResult = { licensed: number; used: number; devices: Device[]; error?: string };

function deviceName() {
  const agent = navigator.userAgent;
  if (/Windows/i.test(agent)) return "Windows";
  if (/Macintosh|Mac OS/i.test(agent)) return "macOS";
  if (/Linux/i.test(agent)) return "Linux";
  return "Este equipo";
}

export function DesktopEntry() {
  const { locale } = useLocale();
  const es = locale.startsWith("es");
  const [loading, setLoading] = useState(true);
  const [licensed, setLicensed] = useState(0);
  const [used, setUsed] = useState(0);
  const [devices, setDevices] = useState<Device[]>([]);
  const [currentId, setCurrentId] = useState("");
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");

  async function refreshDevices() {
    const response = await fetch("/api/billing/desktop-devices", { cache: "no-store" });
    const result = await response.json() as DeviceResult;
    if (!response.ok) throw new Error(result.error ?? "DEVICE_SERVICE_UNAVAILABLE");
    setLicensed(result.licensed);
    setUsed(result.used);
    setDevices(result.devices);
  }

  useEffect(() => {
    let active = true;
    async function start() {
      try {
        const sessionResponse = await fetch("/api/auth", { cache: "no-store" });
        const session = await sessionResponse.json() as Session;
        if (!session.user) {
          window.location.replace("/account?next=%2Fdesktop");
          return;
        }
        const accessResponse = await fetch("/api/billing/access", { cache: "no-store" });
        const access = await accessResponse.json() as Access;
        if (!accessResponse.ok) throw new Error("DEVICE_SERVICE_UNAVAILABLE");
        if (!access.desktopInstallations) throw new Error("DESKTOP_LICENSE_REQUIRED");
        let id = localStorage.getItem("cbm.desktop.device-id");
        if (!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
          id = crypto.randomUUID();
          localStorage.setItem("cbm.desktop.device-id", id);
        }
        if (!active) return;
        setCurrentId(id);
        const enrollment = await fetch("/api/billing/desktop-devices", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ deviceId: id, deviceName: `${deviceName()} · CBM Desktop` }),
        });
        const result = await enrollment.json() as DeviceResult;
        if (!enrollment.ok) throw new Error(result.error ?? "DEVICE_SERVICE_UNAVAILABLE");
        if (active) {
          setLicensed(result.licensed);
          setUsed(result.used);
          await refreshDevices();
        }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "DEVICE_SERVICE_UNAVAILABLE");
      } finally {
        if (active) setLoading(false);
      }
    }
    void start();
    return () => { active = false; };
  }, []);

  async function deactivate(deviceId: string) {
    setBusyId(deviceId);
    setError("");
    try {
      const response = await fetch("/api/billing/desktop-devices", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ deviceId }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "DEVICE_SERVICE_UNAVAILABLE");
      await refreshDevices();
      if (deviceId === currentId) setError("THIS_DEVICE_DEACTIVATED");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "DEVICE_SERVICE_UNAVAILABLE");
    } finally {
      setBusyId("");
    }
  }

  const messages: Record<string, string> = es ? {
    DESKTOP_LICENSE_REQUIRED: "Esta cuenta no tiene una licencia CBM Desktop. Compra una para abrir la aplicación.",
    DESKTOP_DEVICE_LIMIT_REACHED: "Ya usaste todos los equipos incluidos en tu compra. Desactiva uno de la lista para liberar su lugar.",
    DEVICE_SERVICE_UNAVAILABLE: "No pudimos validar la licencia ahora. Comprueba tu conexión e inténtalo de nuevo.",
    THIS_DEVICE_DEACTIVATED: "Este equipo quedó desactivado. Vuelve a iniciar para asignar un equipo disponible.",
  } : {
    DESKTOP_LICENSE_REQUIRED: "This account has no CBM Desktop license. Buy one to open the app.",
    DESKTOP_DEVICE_LIMIT_REACHED: "All computers included with your purchase are in use. Deactivate one below to free a seat.",
    DEVICE_SERVICE_UNAVAILABLE: "We could not validate the license. Check your connection and try again.",
    THIS_DEVICE_DEACTIVATED: "This computer is deactivated. Start again to use an available seat.",
  };

  return <main className="mx-auto min-h-[72vh] max-w-4xl px-5 py-14 sm:px-8 sm:py-20">
    <p className="text-xs font-semibold uppercase tracking-[.2em] text-emerald-800">CBM by Rekov <span className="mx-2 text-slate-300">/</span> CBM Desktop</p>
    <h1 className="mt-6 max-w-2xl text-4xl font-semibold tracking-tight text-slate-950 sm:text-5xl">{loading ? (es ? "Preparando tu espacio." : "Getting your workspace ready.") : error ? (es ? "No pudimos iniciar CBM Desktop." : "CBM Desktop could not start.") : (es ? "Listo para planificar." : "Ready to plan.")}</h1>
    {loading ? <p className="mt-4 text-slate-600">{es ? "Estamos comprobando tu licencia." : "Checking your license."}</p> : null}
    {error ? <div className="mt-6 border-l-2 border-amber-600 bg-white px-5 py-4 text-sm leading-6 text-slate-700" role="alert">{messages[error] ?? (es ? "No se pudo validar el equipo." : "This computer could not be validated.")}</div> : null}
    {!loading && error === "DESKTOP_LICENSE_REQUIRED" ? <Link className="mt-6 inline-flex bg-slate-950 px-5 py-3 text-sm font-semibold text-white" href="/pricing">{es ? "Ver licencia Desktop" : "View Desktop license"}</Link> : null}
    {!loading && !error ? <section className="mt-8 border border-slate-200 bg-white p-5 sm:p-7">
      <p className="text-sm text-slate-600">{es ? `Este equipo ocupa ${used} de ${licensed} licencias.` : `This computer uses ${used} of ${licensed} licenses.`}</p>
      <Link className="mt-5 inline-flex bg-lime-300 px-5 py-3 text-sm font-semibold text-slate-950 hover:bg-lime-200" href="/planner">{es ? "Abrir planificador" : "Open load planner"} →</Link>
      <h2 className="mt-9 border-t border-slate-200 pt-6 text-sm font-semibold text-slate-950">{es ? "Equipos con acceso" : "Computers with access"}</h2>
      <ul className="mt-3 divide-y divide-slate-100">
        {devices.map((device) => <li key={device.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"><span className="text-slate-700">{device.name}{device.id === currentId ? (es ? " · este equipo" : " · this computer") : ""}</span><button type="button" disabled={busyId === device.id} onClick={() => void deactivate(device.id)} className="text-xs font-semibold text-slate-500 underline underline-offset-2 hover:text-red-700 disabled:opacity-50">{busyId === device.id ? (es ? "Un momento…" : "Please wait…") : (es ? "Desactivar" : "Deactivate")}</button></li>)}
      </ul>
    </section> : null}
  </main>;
}
