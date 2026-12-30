"use client";

import { getActionErrorMessage } from "@/lib/user-error";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/components/ui/use-toast";
import { updateEvent } from "@/lib/actions";
import type { EventDetailsForEdit } from "@/lib/api/eventos";
import { EVENT_CATEGORY_LABELS, type EventCategory } from "@/types/event";

/** Statuses that can be set here. CANCELED/DELETED have their own buttons. */
const EDITABLE_STATUSES = {
  DRAFT: "Borrador (no se ve en el sitio)",
  ACTIVE: "Activo (publicado)",
  CONCLUDED: "Finalizado",
} as const;
type EditableStatus = keyof typeof EDITABLE_STATUSES;
const NO_CATEGORY = "NONE";

function isEditableStatus(status: string): status is EditableStatus {
  return status in EDITABLE_STATUSES;
}

export default function EventDetailsForm({ event }: { event: EventDetailsForEdit }) {
  const router = useRouter();
  const statusEditable = isEditableStatus(event.status);
  const [status, setStatus] = useState<string>(event.status);
  const [category, setCategory] = useState<string>(event.category ?? NO_CATEGORY);
  const [ageRestriction, setAgeRestriction] = useState<string>(
    event.ageRestriction ? String(event.ageRestriction) : "",
  );
  const [restrictions, setRestrictions] = useState<string[]>(event.restrictions);
  const [newRestriction, setNewRestriction] = useState("");
  const [legalText, setLegalText] = useState(event.legalText ?? "");
  const [website, setWebsite] = useState(event.website ?? "");
  const [isSaving, setIsSaving] = useState(false);

  const addRestriction = () => {
    const value = newRestriction.trim();
    if (!value || restrictions.includes(value)) return;
    setRestrictions([...restrictions, value]);
    setNewRestriction("");
  };

  const save = async () => {
    const age = ageRestriction.trim() === "" ? null : Number(ageRestriction);
    if (age !== null && (!Number.isInteger(age) || age <= 0 || age > 99)) {
      toast({ variant: "destructive", title: "La edad mínima tiene que ser un número entre 1 y 99" });
      return;
    }
    const site = website.trim();
    if (site && !/^https?:\/\/\S+$/.test(site)) {
      toast({ variant: "destructive", title: "El sitio web tiene que empezar con http:// o https://" });
      return;
    }

    setIsSaving(true);
    try {
      const data: Parameters<typeof updateEvent>[0] = {
        category: category === NO_CATEGORY ? null : (category as EventCategory),
        ageRestriction: age,
        restrictions,
        legalText: legalText.trim() || null,
        website: site || null,
        ...(statusEditable && isEditableStatus(status) ? { status } : {}),
      };
      await updateEvent(data, event.id);
      toast({ title: "Detalles del evento guardados" });
      router.refresh();
    } catch (error) {
      toast({
        variant: "destructive",
        title: "No se pudieron guardar los cambios",
        description: getActionErrorMessage(error, undefined),
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-8">
      <section className="space-y-2">
        <Label htmlFor="event-status">Estado</Label>
        {statusEditable ? (
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger id="event-status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(EDITABLE_STATUSES).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <p className="text-sm text-muted-foreground">
            El evento está {event.status === "CANCELED" ? "cancelado" : "eliminado"} y su estado ya
            no se puede cambiar.
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          Para cancelar el evento usá el botón &quot;Cancelar evento&quot; del inicio del evento.
        </p>
      </section>

      <section className="grid gap-6 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="event-category">Categoría</Label>
          <Select value={category} onValueChange={setCategory}>
            <SelectTrigger id="event-category">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_CATEGORY}>Sin categoría</SelectItem>
              {Object.entries(EVENT_CATEGORY_LABELS).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="event-age">Edad mínima (opcional)</Label>
          <Input
            id="event-age"
            type="number"
            min={1}
            max={99}
            placeholder="Ej: 18"
            value={ageRestriction}
            onChange={(e) => setAgeRestriction(e.target.value)}
          />
        </div>
      </section>

      <section className="space-y-2">
        <Label htmlFor="event-restriction">Restricciones de acceso</Label>
        <div className="flex gap-2">
          <Input
            id="event-restriction"
            placeholder="Ej: No se permite el ingreso con bebidas"
            value={newRestriction}
            onChange={(e) => setNewRestriction(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addRestriction();
              }
            }}
          />
          <Button type="button" variant="outline" onClick={addRestriction}>
            <Plus className="mr-1 h-4 w-4" />
            Agregar
          </Button>
        </div>
        {restrictions.length > 0 ? (
          <ul className="space-y-1">
            {restrictions.map((restriction) => (
              <li
                key={restriction}
                className="flex items-center justify-between rounded-md border px-3 py-2 text-sm"
              >
                <span>{restriction}</span>
                <button
                  type="button"
                  aria-label={`Quitar ${restriction}`}
                  className="text-muted-foreground hover:text-destructive"
                  onClick={() => setRestrictions(restrictions.filter((r) => r !== restriction))}
                >
                  <X className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground">Sin restricciones cargadas.</p>
        )}
      </section>

      <section className="space-y-2">
        <Label htmlFor="event-legal">Texto legal (opcional)</Label>
        <Textarea
          id="event-legal"
          rows={5}
          placeholder="Términos y condiciones del evento"
          value={legalText}
          onChange={(e) => setLegalText(e.target.value)}
        />
      </section>

      <section className="space-y-2">
        <Label htmlFor="event-website">Sitio web (opcional)</Label>
        <Input
          id="event-website"
          type="url"
          placeholder="https://"
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
        />
      </section>

      <Button onClick={save} disabled={isSaving}>
        {isSaving ? "Guardando..." : "Guardar cambios"}
      </Button>
    </div>
  );
}
