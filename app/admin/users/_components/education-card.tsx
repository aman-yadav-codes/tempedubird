"use client";

import React, { useEffect, useMemo, useState } from "react";
import { GraduationCap, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";

import { FieldError } from "./field-error";
import { SearchOrManualField } from "./search-or-manual-field";
import type { EducationForm } from "./types";

type AcademicLevelOption = { id: number; name: string; code?: string | null };
type MasterCourseOption = {
    id: number;
    name: string;
    code?: string | null;
    authority_type?: string | null;
    board_id?: number | null;
    university_id?: number | null;
    education_level_id?: number | null;
};
type BoardOption = { id: number; name: string; board_type?: string | null };
type UniversityOption = { id: number; name: string; code?: string | null; university_type?: string | null };
type SchoolCollegeOption = {
    id: number;
    name: string;
    board_id?: number | null;
    parent_university_id?: number | null;
    board_name?: string | null;
    institution_type?: string | null;
};

type EducationMasterBundle = {
    academicLevels: AcademicLevelOption[];
    courses: MasterCourseOption[];
    boards: BoardOption[];
    universities: UniversityOption[];
    institutions: SchoolCollegeOption[];
};

let cachedEduMasterOptions: EducationMasterBundle | null = null;
let inFlightEduMasterPromise: Promise<EducationMasterBundle> | null = null;

async function loadEducationMasterBundle(accessToken: string | null): Promise<EducationMasterBundle> {
    if (cachedEduMasterOptions) return cachedEduMasterOptions;
    if (inFlightEduMasterPromise) return inFlightEduMasterPromise;

    inFlightEduMasterPromise = fetch("/api/admin/education-master/options", {
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
    })
        .then(async (res) => {
            if (!res.ok) throw new Error("Failed to load education master data");
            const data = await res.json();
            cachedEduMasterOptions = {
                academicLevels: data.academicLevels || [],
                courses: data.courses || [],
                boards: data.boards || [],
                universities: data.universities || [],
                institutions: data.institutions || [],
            };
            return cachedEduMasterOptions;
        })
        .finally(() => {
            inFlightEduMasterPromise = null;
        });

    return inFlightEduMasterPromise;
}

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
    const [bundle, setBundle] = useState<EducationMasterBundle | null>(cachedEduMasterOptions);

    useEffect(() => {
        let mounted = true;
        loadEducationMasterBundle(accessToken)
            .then((data) => {
                if (mounted) setBundle(data);
            })
            .catch(() => {});
        return () => {
            mounted = false;
        };
    }, [accessToken]);

    // Auto-infer academic_level_id if editing an existing qualification that matches a master course
    useEffect(() => {
        if (!bundle || education.academic_level_id || !education.qualification) return;
        const matched = bundle.courses.find(
            (c) => c.name.trim().toLowerCase() === education.qualification.trim().toLowerCase()
        );
        if (matched?.education_level_id) {
            onChange({ academic_level_id: String(matched.education_level_id) });
        }
    }, [bundle, education.academic_level_id, education.qualification]);

    const academicLevels = bundle?.academicLevels || [];
    const selectedLevelId = education.academic_level_id ? Number(education.academic_level_id) : 0;

    // 1. Build Board / University options ordered contextually by Academic Level
    const boardUniversityOptions = useMemo(() => {
        const boards = (bundle?.boards || []).map((b) => ({
            id: `board:${b.id}`,
            rawId: b.id,
            kind: "board" as const,
            name: b.name,
            label: `${b.name} (Board)`,
        }));
        const universities = (bundle?.universities || []).map((u) => ({
            id: `university:${u.id}`,
            rawId: u.id,
            kind: "university" as const,
            name: u.name,
            label: `${u.name} (University)`,
        }));
        // School-level IDs (230-234): show Boards first; Higher Ed (235-238): show Universities first
        if (selectedLevelId >= 230 && selectedLevelId <= 234) {
            return [...boards, ...universities];
        }
        return [...universities, ...boards];
    }, [bundle, selectedLevelId]);

    // 3. Schools & Colleges fetched from Education Master (prioritizing matching board/university when selected)
    const schoolCollegeOptions = useMemo(() => {
        const list = bundle?.institutions || [];
        const buId = education.board_university_id || "";
        if (buId.startsWith("board:")) {
            const bId = Number(buId.replace("board:", ""));
            const matching = list.filter((inst) => Number(inst.board_id) === bId);
            if (matching.length > 0) return matching;
        }
        if (buId.startsWith("university:")) {
            const uId = Number(buId.replace("university:", ""));
            const matching = list.filter((inst) => Number(inst.parent_university_id) === uId);
            if (matching.length > 0) return matching;
        }
        return list;
    }, [bundle, education.board_university_id]);

    return (
        <div className="space-y-3 rounded-md border p-3.5 bg-background">
            <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-sm font-semibold">
                    <GraduationCap className="size-4 text-primary" />
                    Education {index + 1}
                </span>
                <Button type="button" variant="ghost" size="icon-sm" onClick={onDelete}>
                    <Trash2 className="size-4" />
                    <span className="sr-only">Remove education</span>
                </Button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
                {/* 1. Academic Level */}
                <div className="space-y-1.5">
                    <Label className="text-xs font-medium">1. Academic Level</Label>
                    <Select
                        value={education.academic_level_id || "__all__"}
                        onValueChange={(val) => {
                            const nextLevel = val === "__all__" ? "" : val;
                            onChange({
                                academic_level_id: nextLevel,
                                qualification: "",
                            });
                        }}
                    >
                        <SelectTrigger className="w-full h-9 text-xs">
                            <SelectValue placeholder="Select academic level" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="__all__" className="text-xs text-muted-foreground">
                                All Academic Levels
                            </SelectItem>
                            {academicLevels.map((lvl) => (
                                <SelectItem key={lvl.id} value={String(lvl.id)} className="text-xs">
                                    {lvl.name}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>

                {/* 2. Course / Degree (depends on Academic Level) */}
                <div className="space-y-1.5">
                    <SearchOrManualField<MasterCourseOption>
                        key={`course-${index}-${selectedLevelId}`}
                        label="2. Course / Degree / Programme"
                        selectedValue={education.qualification}
                        displayText={education.qualification}
                        placeholder={
                            selectedLevelId > 0
                                ? "Select course for selected level"
                                : "Select or type course / degree"
                        }
                        searchPlaceholder="Search course or degree..."
                        manualPlaceholder="Enter course / degree (e.g. B.Tech, MBA)"
                        emptyText="No course found for this academic level"
                        customValueLabel={(value) => `Use custom course: "${value}"`}
                        fetcher={async (search, page) => {
                            const dataBundle = bundle || (await loadEducationMasterBundle(accessToken));
                            const list = selectedLevelId > 0
                                ? (dataBundle.courses || []).filter(
                                      (c) => Number(c.education_level_id) === selectedLevelId
                                  )
                                : dataBundle.courses || [];
                            const q = search.trim().toLowerCase();
                            const matched = q
                                ? list.filter(
                                      (c) =>
                                          c.name.toLowerCase().includes(q) ||
                                          (c.code || "").toLowerCase().includes(q)
                                  )
                                : list;
                            const pageSize = 20;
                            const start = (page - 1) * pageSize;
                            return {
                                data: matched.slice(start, start + pageSize),
                                hasMore: start + pageSize < matched.length,
                            };
                        }}
                        getValue={(item) => item.name}
                        getLabel={(item) => item.code ? `${item.name} (${item.code})` : item.name}
                        onSelectItem={(item) => {
                            const patch: Partial<EducationForm> = {
                                qualification: item.name,
                            };
                            if (item.education_level_id && !education.academic_level_id) {
                                patch.academic_level_id = String(item.education_level_id);
                            }
                            if (item.board_id && bundle?.boards) {
                                const b = bundle.boards.find((x) => Number(x.id) === Number(item.board_id));
                                if (b) {
                                    patch.board_university_id = `board:${b.id}`;
                                    patch.board_university_name = b.name;
                                }
                            } else if (item.university_id && bundle?.universities) {
                                const u = bundle.universities.find((x) => Number(x.id) === Number(item.university_id));
                                if (u) {
                                    patch.board_university_id = `university:${u.id}`;
                                    patch.board_university_name = u.name;
                                }
                            }
                            onChange(patch);
                        }}
                        onManualChange={(value) => onChange({ qualification: value })}
                    />
                    <FieldError message={errors[`education.${index}.qualification`]} />
                </div>

                {/* 3. Board / University */}
                <div className="space-y-1.5">
                    <SearchOrManualField<{ id: string; rawId: number; kind: "board" | "university"; name: string; label: string }>
                        key={`bu-${index}-${selectedLevelId}`}
                        label="3. Board / University"
                        selectedValue={education.board_university_id || education.board_university_name || ""}
                        displayText={education.board_university_name || ""}
                        placeholder="Select board or university"
                        searchPlaceholder="Search board or university..."
                        manualPlaceholder="Enter board or university manually"
                        emptyText="No board or university found"
                        customValueLabel={(value) => `Use custom board/university: "${value}"`}
                        fetcher={async (search, page) => {
                            const q = search.trim().toLowerCase();
                            const matched = q
                                ? boardUniversityOptions.filter((opt) =>
                                      opt.label.toLowerCase().includes(q)
                                  )
                                : boardUniversityOptions;
                            const pageSize = 20;
                            const start = (page - 1) * pageSize;
                            return {
                                data: matched.slice(start, start + pageSize),
                                hasMore: start + pageSize < matched.length,
                            };
                        }}
                        getValue={(item) => item.id}
                        getLabel={(item) => item.label}
                        onSelectItem={(item) =>
                            onChange({
                                board_university_id: item.id,
                                board_university_name: item.name,
                            })
                        }
                        onManualChange={(value) =>
                            onChange({
                                board_university_id: "",
                                board_university_name: value,
                            })
                        }
                    />
                </div>

                {/* 4. School / College Name (from Education Master Schools & Colleges) */}
                <div className="space-y-1.5">
                    <SearchOrManualField<SchoolCollegeOption>
                        key={`inst-${index}-${education.board_university_id || "all"}`}
                        label="4. School / College Name"
                        selectedValue={
                            education.institution_id
                                ? String(education.institution_id)
                                : education.institution_name || ""
                        }
                        displayText={education.institution_name || ""}
                        placeholder="Select or type school / college"
                        searchPlaceholder="Search school or college name..."
                        manualPlaceholder="Enter school / college name manually"
                        emptyText="No school or college found"
                        customValueLabel={(value) => `Use custom college/school: "${value}"`}
                        isInitiallyManual={Boolean(education.institution_name && !education.institution_id)}
                        fetcher={async (search, page) => {
                            const q = search.trim().toLowerCase();
                            const base = schoolCollegeOptions;
                            const matched = q
                                ? base.filter((inst) => inst.name.toLowerCase().includes(q))
                                : base;
                            const pageSize = 20;
                            const start = (page - 1) * pageSize;
                            return {
                                data: matched.slice(start, start + pageSize),
                                hasMore: start + pageSize < matched.length,
                            };
                        }}
                        getValue={(item) => String(item.id)}
                        getLabel={(item) =>
                            item.institution_type ? `${item.name} (${item.institution_type})` : item.name
                        }
                        onSelectItem={(item) =>
                            onChange({
                                institution_id: String(item.id),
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
                    <FieldError
                        message={
                            errors[`education.${index}.institution_id`] ||
                            errors[`education.${index}.institution_name`]
                        }
                    />
                </div>

                {/* 5. Duration (From Year - To Year) */}
                <div className="grid grid-cols-2 gap-3 sm:col-span-2">
                    <div className="space-y-1.5">
                        <Label className="text-xs font-medium">5. Duration — From Year</Label>
                        <Input
                            type="number"
                            placeholder="e.g. 2020"
                            value={education.from_year}
                            onChange={(event) => onChange({ from_year: event.target.value })}
                            className="h-9 text-xs"
                        />
                    </div>
                    <div className="space-y-1.5">
                        <Label className="text-xs font-medium">To Year</Label>
                        <Input
                            type="number"
                            placeholder="e.g. 2024"
                            value={education.to_year}
                            onChange={(event) => onChange({ to_year: event.target.value })}
                            className="h-9 text-xs"
                        />
                    </div>
                </div>
            </div>
            <FieldError message={errors[`education.${index}.years`]} />
        </div>
    );
}
