import { GraduationCap, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { FieldError } from "./field-error";
import { SearchOrManualField } from "./search-or-manual-field";
import type {
    EducationForm,
    MasterOrgOption,
    QualificationOption,
} from "./types";

type EducationCardProps = {
    education: EducationForm;
    index: number;
    errors: Record<string, string>;
    accessToken: string | null;
    onChange: (patch: Partial<EducationForm>) => void;
    onDelete: () => void;
};

export function EducationCard({
    education,
    index,
    errors,
    accessToken,
    onChange,
    onDelete,
}: EducationCardProps) {
    return (
        <div className="space-y-3 rounded-md border p-3">
            <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-sm font-medium">
                    <GraduationCap className="size-4" />
                    Education {index + 1}
                </span>
                <Button type="button" variant="ghost" size="icon-sm" onClick={onDelete}>
                    <Trash2 className="size-4" />
                    <span className="sr-only">Remove education</span>
                </Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                    <SearchOrManualField<QualificationOption>
                        label="Qualification"
                        selectedValue={education.qualification}
                        displayText={education.qualification}
                        placeholder="Select or type qualification"
                        searchPlaceholder="Search qualification or type manually..."
                        manualPlaceholder="Enter qualification (e.g. B.Tech, M.Sc, MBA)"
                        emptyText="No qualification found"
                        customValueLabel={(value) => `Use custom qualification: "${value}"`}
                        fetcher={async (search, page) => {
                            const res = await fetch(
                                `/api/admin/categories/qualifications?search=${encodeURIComponent(search)}&page=${page}&limit=10`,
                                {
                                    headers: accessToken
                                        ? { Authorization: `Bearer ${accessToken}` }
                                        : {},
                                }
                            );

                            if (!res.ok) {
                                throw new Error("Failed to fetch qualifications");
                            }

                            const json = await res.json();

                            return {
                                data: (json.data || []) as QualificationOption[],
                                hasMore: page < (json.pageCount || 1),
                            };
                        }}
                        getValue={(item) => item.name}
                        getLabel={(item) => item.name}
                        onSelectItem={(item) => onChange({ qualification: item.name })}
                        onManualChange={(value) => onChange({ qualification: value })}
                    />
                    <FieldError message={errors[`education.${index}.qualification`]} />
                </div>
                <div className="space-y-1.5">
                    <SearchOrManualField<MasterOrgOption>
                        label="Institution"
                        selectedValue={
                            education.institution_id
                                ? `institution_profile:${education.institution_id}`
                                : education.institution_name || ""
                        }
                        displayText={education.institution_name || ""}
                        placeholder="Select or type institution"
                        searchPlaceholder="Search institute/university or type name..."
                        manualPlaceholder="Enter institute / university name manually"
                        emptyText="No institution found"
                        customValueLabel={(value) => `Use custom institution: "${value}"`}
                        isInitiallyManual={Boolean(education.institution_name && !education.institution_id)}
                        fetcher={async (search, page) => {
                            const res = await fetch(
                                `/api/admin/master-data/organizations?type=institution&search=${encodeURIComponent(search)}&page=${page}&limit=10`,
                                {
                                    headers: accessToken
                                        ? { Authorization: `Bearer ${accessToken}` }
                                        : {},
                                }
                            );

                            if (!res.ok) throw new Error("Failed to fetch institutions");

                            const json = await res.json();
                            return {
                                data: (json.data || []) as MasterOrgOption[],
                                hasMore: page < (json.pageCount || 1),
                            };
                        }}
                        getValue={(item) => `${item.source || "institution_profile"}:${item.id}`}
                        getLabel={(item) => item.name}
                        onSelectItem={(item) =>
                            onChange({
                                institution_id: item.source === "institution_profile" ? String(item.id) : "",
                                institution_name: item.name,
                            })
                        }
                        onManualChange={(value) =>
                            onChange({
                                institution_id: "",
                                institution_name: value,
                            })
                        }
                    />
                    <FieldError message={errors[`education.${index}.institution_id`] || errors[`education.${index}.institution_name`]} />
                </div>
                <div className="grid grid-cols-2 gap-3 sm:col-span-2">
                    <div className="space-y-1.5">
                        <Label>From year</Label>
                        <Input
                            type="number"
                            value={education.from_year}
                            onChange={(event) => onChange({ from_year: event.target.value })}
                        />
                    </div>
                    <div className="space-y-1.5">
                        <Label>To year</Label>
                        <Input
                            type="number"
                            value={education.to_year}
                            onChange={(event) => onChange({ to_year: event.target.value })}
                        />
                    </div>
                </div>
            </div>
            <FieldError message={errors[`education.${index}.years`]} />
        </div>
    );
}
