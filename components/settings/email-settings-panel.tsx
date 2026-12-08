"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Loader2, Mail, Save, Send, Server } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useActiveInstitution } from "@/hooks/use-active-institution";
import { useAuthStore } from "@/store";
import { cn } from "@/lib/utils";

type EmailProvider = "smtp" | "gmail" | "resend";

export function EmailSettingsPanel({
  compact = false,
  onSaved,
}: {
  compact?: boolean;
  onSaved?: () => void;
}) {
  const { accessToken, user } = useAuthStore();
  const { activeInstitution } = useActiveInstitution();
  const institutionId = activeInstitution?.id;

  const [loading, setLoading] = useState(!compact);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [configured, setConfigured] = useState(false);

  const [provider, setProvider] = useState<EmailProvider>("smtp");
  const [smtpHost, setSmtpHost] = useState("");
  const [smtpPort, setSmtpPort] = useState("587");
  const [smtpSecure, setSmtpSecure] = useState(false);
  const [smtpUser, setSmtpUser] = useState("");
  const [smtpPass, setSmtpPass] = useState("");
  const [hasPassword, setHasPassword] = useState(false);
  const [fromName, setFromName] = useState("");
  const [fromEmail, setFromEmail] = useState("");
  const [resendKey, setResendKey] = useState("");
  const [hasResendKey, setHasResendKey] = useState(false);
  const [testTo, setTestTo] = useState(user?.email || "");

  const loadSettings = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    try {
      const qs = institutionId ? `?institutionId=${institutionId}` : "";
      const res = await fetch(`/api/admin/settings/email${qs}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load email settings");
      setConfigured(Boolean(json.configured));
      const s = json.settings || {};
      setProvider((s.provider as EmailProvider) || "smtp");
      setSmtpHost(s.smtp_host || "");
      setSmtpPort(String(s.smtp_port || 587));
      setSmtpSecure(Boolean(s.smtp_secure));
      setSmtpUser(s.smtp_user || "");
      setHasPassword(Boolean(s.has_password));
      setFromName(s.from_name || "");
      setFromEmail(s.from_email || "");
      setHasResendKey(Boolean(s.has_resend_key));
    } catch (err) {
      if (!compact) {
        toast.error(err instanceof Error ? err.message : "Failed to load email settings");
      }
    } finally {
      setLoading(false);
    }
  }, [accessToken, institutionId, compact]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const handleProviderSelect = (next: EmailProvider) => {
    setProvider(next);
    if (next === "gmail") {
      setSmtpHost("smtp.gmail.com");
      setSmtpPort("465");
      setSmtpSecure(true);
    } else if (next === "smtp" && smtpHost === "smtp.gmail.com") {
      setSmtpHost("");
      setSmtpPort("587");
      setSmtpSecure(false);
    }
  };

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!accessToken) return;
    setSaving(true);
    try {
      const res = await fetch("/api/admin/settings/email", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          institutionId,
          provider,
          smtp_host: provider === "gmail" ? "smtp.gmail.com" : smtpHost.trim(),
          smtp_port: Number(smtpPort) || (provider === "gmail" ? 465 : 587),
          smtp_secure: smtpSecure,
          smtp_user: smtpUser.trim(),
          smtp_pass: smtpPass.trim() || undefined,
          from_name: fromName.trim(),
          from_email: fromEmail.trim() || smtpUser.trim(),
          resend_api_key: resendKey.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to save email settings");
      setConfigured(Boolean(json.configured));
      setHasPassword(Boolean(json.settings?.has_password));
      setHasResendKey(Boolean(json.settings?.has_resend_key));
      setSmtpPass("");
      setResendKey("");
      toast.success(json.message || "Email settings saved");
      onSaved?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save email settings");
    } finally {
      setSaving(false);
    }
  };

  const handleSendTest = async () => {
    if (!accessToken) return;
    setTesting(true);
    try {
      const res = await fetch("/api/admin/settings/email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          institutionId,
          to: testTo.trim() || user?.email,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Test email failed");
      toast.success(json.message || "Test email sent!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Test email failed");
    } finally {
      setTesting(false);
    }
  };

  if (loading) {
    return (
      <div className="py-10 flex items-center justify-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        <span>Loading email configuration...</span>
      </div>
    );
  }

  return (
    <form onSubmit={(e) => void handleSave(e)} className={cn("space-y-4", !compact && "rounded-xl border bg-card p-6 shadow-xs")}>
      {!compact && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold flex items-center gap-2">
              <Mail className="size-5 text-primary" />
              <span>Email / SMTP Configuration</span>
            </h2>
            <p className="text-xs text-muted-foreground">
              Configure outgoing email credentials for Work Chat invitations, OTP verification, and notifications.
            </p>
          </div>
          <Badge
            variant="outline"
            className={
              configured
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 gap-1"
                : "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
            }
          >
            {configured && <CheckCircle2 className="size-3.5" />}
            <span>{configured ? "Configured & Ready" : "Not Configured"}</span>
          </Badge>
        </div>
      )}

      {/* Provider selector */}
      <div className="space-y-1.5">
        <Label className="text-xs font-semibold">Email Provider</Label>
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { id: "smtp", label: "Custom SMTP" },
              { id: "gmail", label: "Gmail (App Pass)" },
              { id: "resend", label: "Resend API" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleProviderSelect(item.id)}
              className={cn(
                "px-3 py-2 rounded-lg border text-xs font-semibold transition-all cursor-pointer",
                provider === item.id
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border bg-background text-muted-foreground hover:text-foreground",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {provider === "resend" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5 sm:col-span-2">
            <Label className="text-xs font-semibold">Resend API Key *</Label>
            <Input
              type="password"
              value={resendKey}
              onChange={(e) => setResendKey(e.target.value)}
              placeholder={hasResendKey ? "•••••••••••••••• (saved, enter to replace)" : "re_xxxxxxxxxxxxx"}
              className="h-9 text-xs"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">From Email *</Label>
            <Input
              value={fromEmail}
              onChange={(e) => setFromEmail(e.target.value)}
              placeholder="noreply@yourdomain.com"
              className="h-9 text-xs"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Sender Name</Label>
            <Input
              value={fromName}
              onChange={(e) => setFromName(e.target.value)}
              placeholder="EduBird Workspace"
              className="h-9 text-xs"
            />
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {provider === "smtp" && (
            <>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">SMTP Host *</Label>
                <Input
                  value={smtpHost}
                  onChange={(e) => setSmtpHost(e.target.value)}
                  placeholder="smtp.hostinger.com or smtp.gmail.com"
                  className="h-9 text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Port *</Label>
                  <Input
                    type="number"
                    value={smtpPort}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSmtpPort(val);
                      if (val === "465") {
                        setSmtpSecure(true);
                      } else if (val === "587" || val === "25" || val === "2525") {
                        setSmtpSecure(false);
                      }
                    }}
                    placeholder="587"
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">SSL / TLS</Label>
                  <label className="h-9 px-3 rounded-md border bg-background flex items-center gap-2 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={smtpSecure}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setSmtpSecure(checked);
                        if (checked && smtpPort === "587") setSmtpPort("465");
                        if (!checked && smtpPort === "465") setSmtpPort("587");
                      }}
                      className="accent-primary"
                    />
                    <span>SSL (465)</span>
                  </label>
                </div>
              </div>
            </>
          )}

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">
              {provider === "gmail" ? "Gmail Address *" : "SMTP Username / Email *"}
            </Label>
            <Input
              value={smtpUser}
              onChange={(e) => setSmtpUser(e.target.value)}
              placeholder="you@gmail.com"
              className="h-9 text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">
              {provider === "gmail" ? "Gmail App Password *" : "SMTP Password *"}
            </Label>
            <Input
              type="password"
              value={smtpPass}
              onChange={(e) => setSmtpPass(e.target.value)}
              placeholder={hasPassword ? "•••••••••••• (saved, enter to update)" : "16-char App Password / SMTP Pass"}
              className="h-9 text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">From Email (optional)</Label>
            <Input
              value={fromEmail}
              onChange={(e) => setFromEmail(e.target.value)}
              placeholder={smtpUser || "noreply@yourdomain.com"}
              className="h-9 text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Sender Name</Label>
            <Input
              value={fromName}
              onChange={(e) => setFromName(e.target.value)}
              placeholder="EduBird"
              className="h-9 text-xs"
            />
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t">
        {!compact && (
          <div className="flex items-center gap-2">
            <Input
              value={testTo}
              onChange={(e) => setTestTo(e.target.value)}
              placeholder="Test email recipient..."
              className="h-8 w-52 text-xs"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={testing || !configured}
              onClick={() => void handleSendTest()}
              className="h-8 text-xs gap-1.5 cursor-pointer"
            >
              {testing ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
              <span>Send Test Email</span>
            </Button>
          </div>
        )}

        <Button type="submit" size="sm" disabled={saving} className="h-8 px-4 text-xs font-semibold gap-1.5 ml-auto cursor-pointer">
          {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
          <span>{compact ? "Save & Send Invite" : "Save Email Settings"}</span>
        </Button>
      </div>
    </form>
  );
}
