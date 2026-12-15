"use client";

import React, { useEffect, useState } from "react";
import {
  ChevronDown,
  Globe,
  Loader2,
  MapPin,
  Navigation,
  Search,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useUserCountry } from "@/hooks/use-user-country";
import { useUserLocation } from "@/hooks/use-user-location";
import { getCatalogCountryMeta } from "@/lib/config/country-config";
import { toast } from "sonner";

export function DashboardCountryLocationControls() {
  const { country, setCountry, availableCountries } = useUserCountry();
  const { location, isDetected, isDetecting, requestLocation, setLocation } =
    useUserLocation();

  const [locationDialogOpen, setLocationDialogOpen] = useState(false);
  const [customLocationInput, setCustomLocationInput] = useState("");
  const [locationSuggestions, setLocationSuggestions] = useState<
    Array<{
      id: string;
      place_id: string;
      name: string;
      description: string;
      secondary_text?: string;
    }>
  >([]);
  const [isLoadingSuggestions, setIsLoadingSuggestions] = useState(false);

  useEffect(() => {
    const handleOpen = () => setLocationDialogOpen(true);
    window.addEventListener("edubird-open-location-dialog", handleOpen);
    return () =>
      window.removeEventListener("edubird-open-location-dialog", handleOpen);
  }, []);

  useEffect(() => {
    const trimmed = customLocationInput.trim();
    if (trimmed.length < 2) {
      setLocationSuggestions([]);
      setIsLoadingSuggestions(false);
      return;
    }
    const timer = setTimeout(async () => {
      setIsLoadingSuggestions(true);
      try {
        const res = await fetch(
          `/api/public/places/autocomplete?input=${encodeURIComponent(trimmed)}&country=all`
        );
        const data = await res.json();
        setLocationSuggestions(
          Array.isArray(data?.predictions) ? data.predictions : []
        );
      } catch {
        setLocationSuggestions([]);
      } finally {
        setIsLoadingSuggestions(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [customLocationInput]);

  return (
    <>
      <div className="flex items-center gap-1.5 shrink-0">
        {/* Country Flag & Code Pill */}
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="flex items-center gap-1 px-2 py-1 h-8 rounded-full border border-border/80 bg-background hover:bg-muted/80 transition-colors cursor-pointer text-xs font-bold text-foreground shrink-0 shadow-2xs"
              title={`Country: ${country.name} (${country.currencyCode} ${country.currencySymbol})`}
              aria-label="Select Country"
            >
              <span className="text-sm leading-none">{country.flag}</span>
              <span className="text-[11px] font-black hidden sm:inline">
                {country.code}
              </span>
              <ChevronDown className="size-3 text-muted-foreground" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className="w-52 p-1.5 rounded-xl shadow-lg max-h-80 overflow-y-auto"
          >
            <DropdownMenuLabel className="text-[10px] uppercase font-bold text-muted-foreground px-2 py-1">
              Select Country &amp; Currency
            </DropdownMenuLabel>
            {availableCountries.map((c) => (
              <DropdownMenuItem
                key={c.code}
                onClick={() => {
                  setCountry(c.code);
                  toast.success(`Country set to ${c.name} ${c.flag}`, {
                    description: `Currency: ${c.currencyCode} (${c.currencySymbol})`,
                  });
                }}
                className={`cursor-pointer text-xs font-medium gap-2.5 py-2 px-2.5 rounded-lg flex items-center justify-between ${
                  country.code === c.code
                    ? "bg-primary/10 text-primary font-bold"
                    : ""
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className="text-base">{c.flag}</span>
                  <span>{c.name}</span>
                </div>
                <span className="text-[11px] text-muted-foreground font-bold font-mono">
                  {c.currencySymbol} {c.currencyCode}
                </span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Location Pin Button */}
        <button
          type="button"
          onClick={() => setLocationDialogOpen(true)}
          className="relative size-8 rounded-full border border-border/80 bg-background hover:bg-muted/80 text-foreground transition-all cursor-pointer shrink-0 shadow-2xs group flex items-center justify-center"
          title={
            location
              ? `Location: ${location} (Click to change)`
              : "Select Location"
          }
          aria-label="Select Location"
        >
          <MapPin className="size-4 text-amber-500 group-hover:scale-110 transition-transform" />
          {isDetected && (
            <span
              className="absolute top-0.5 right-0.5 size-2 rounded-full bg-emerald-500 ring-2 ring-background"
              title="GPS Live Detected"
            />
          )}
        </button>
      </div>

      {/* Location Modal Dialog */}
      <Dialog open={locationDialogOpen} onOpenChange={setLocationDialogOpen}>
        <DialogContent className="w-[92vw] max-w-md rounded-3xl p-5 sm:p-6 gap-4 border shadow-2xl">
          <DialogHeader>
            <div className="flex items-center justify-between">
              <DialogTitle className="text-base sm:text-lg font-black flex items-center gap-2">
                <span className="size-8 rounded-full bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0">
                  <MapPin className="size-4.5" />
                </span>
                <span>Select Your Location</span>
              </DialogTitle>
              {isDetected && (
                <Badge className="bg-emerald-500/15 text-emerald-600 border-emerald-500/30 text-[10px] font-bold">
                  Live GPS Active
                </Badge>
              )}
            </div>
            <DialogDescription className="text-xs text-muted-foreground">
              Choose your active city or region across dashboard &amp; marketplace filters.
            </DialogDescription>
          </DialogHeader>

          <div className="p-3 rounded-2xl bg-muted/40 border border-border/60 flex items-center justify-between text-xs gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground shrink-0">
                Active:
              </span>
              <span className="font-extrabold text-foreground flex items-center gap-1.5 min-w-0 truncate">
                <span className="size-2 rounded-full bg-amber-500 shrink-0 animate-pulse" />
                <span className="truncate">{location || "All Locations"}</span>
              </span>
            </div>
            {location && location !== "All Locations" && (
              <button
                type="button"
                onClick={() => {
                  setLocation("All Locations", false);
                  toast.success("Location set to All Locations");
                }}
                className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-background hover:bg-rose-50 text-[11px] font-bold text-muted-foreground hover:text-rose-600 border border-border/60 transition-colors cursor-pointer"
              >
                <X className="size-3" />
                <span>Clear</span>
              </button>
            )}
          </div>

          <Button
            type="button"
            variant="outline"
            onClick={async () => {
              await requestLocation(false);
              setLocationDialogOpen(false);
            }}
            disabled={isDetecting}
            className="w-full py-4 rounded-2xl border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 text-foreground font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
          >
            {isDetecting ? (
              <>
                <Loader2 className="size-4 animate-spin text-amber-500" />
                <span>Detecting your live coordinates...</span>
              </>
            ) : (
              <>
                <Navigation className="size-4 text-amber-500" />
                <span>Use My Current Location (GPS)</span>
              </>
            )}
          </Button>

          <div className="relative flex items-center justify-center my-0.5">
            <div className="w-full border-t border-border/60" />
            <span className="absolute bg-card px-3 text-[10px] font-extrabold text-muted-foreground uppercase tracking-wider">
              Or Enter Location Worldwide
            </span>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const trimmed = customLocationInput.trim();
              if (trimmed) {
                setLocation(trimmed, false);
                toast.success(`Location set to "${trimmed}"`);
                setCustomLocationInput("");
                setLocationSuggestions([]);
                setLocationDialogOpen(false);
              }
            }}
            className="space-y-3"
          >
            <div className="relative flex items-center">
              <Search className="absolute left-3.5 size-4 text-muted-foreground pointer-events-none" />
              <input
                type="text"
                placeholder="Search any city, country, or area worldwide..."
                value={customLocationInput}
                onChange={(e) => setCustomLocationInput(e.target.value)}
                spellCheck={false}
                autoComplete="off"
                className="w-full h-11 pl-10 pr-20 rounded-2xl bg-background border border-border/80 text-xs sm:text-sm font-medium focus:outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
              />
              {isLoadingSuggestions && (
                <Loader2 className="absolute right-14 size-4 animate-spin text-amber-500 pointer-events-none" />
              )}
              <Button
                type="submit"
                size="sm"
                disabled={!customLocationInput.trim()}
                className="absolute right-1.5 h-8 px-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs cursor-pointer"
              >
                Set
              </Button>
            </div>

            {locationSuggestions.length > 0 && (
              <div className="space-y-1 max-h-56 overflow-y-auto rounded-2xl border border-border/80 bg-background p-1.5 shadow-xl">
                <div className="flex items-center justify-between px-2.5 py-1 text-[10px] font-bold text-muted-foreground uppercase tracking-wider border-b pb-1 mb-1">
                  <span className="flex items-center gap-1.5 text-amber-600">
                    <Globe className="size-3" />
                    Worldwide Suggestions
                  </span>
                  <span className="text-[9px] text-amber-600 bg-amber-500/10 px-2 py-0.5 rounded-full font-bold border border-amber-500/20">
                    Google Places
                  </span>
                </div>
                {locationSuggestions.map((item) => (
                  <button
                    key={item.id || item.place_id}
                    type="button"
                    onClick={() => {
                      let chosen =
                        item.name || item.description.split(",")[0].trim();
                      if (item.secondary_text) {
                        const secParts = item.secondary_text
                          .split(",")
                          .map((p) => p.trim())
                          .filter(Boolean);
                        if (
                          secParts[0] &&
                          !chosen.toLowerCase().includes(secParts[0].toLowerCase())
                        ) {
                          chosen = `${chosen}, ${secParts[0]}`;
                        }
                      }
                      setLocation(chosen, false);
                      toast.success(`Location set to "${chosen}"`);
                      setCustomLocationInput("");
                      setLocationSuggestions([]);
                      setLocationDialogOpen(false);
                    }}
                    className="w-full text-left p-2.5 rounded-xl hover:bg-amber-500/10 transition-all flex items-start gap-2.5 cursor-pointer"
                  >
                    <div className="size-7 rounded-lg bg-amber-500/10 text-amber-500 flex items-center justify-center shrink-0 mt-0.5">
                      <MapPin className="size-3.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-foreground truncate">
                        {item.name}
                      </div>
                      <div className="text-[11px] text-muted-foreground truncate mt-0.5">
                        {item.secondary_text || item.description}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {!customLocationInput.trim() && (
              <div className="pt-1">
                <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-2">
                  <Globe className="size-3 text-amber-500" />
                  <span>Popular Locations Worldwide</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { name: "Varanasi, India", code: "IN" },
                    { name: "New York, USA", code: "US" },
                    { name: "Los Angeles, USA", code: "US" },
                    { name: "New Delhi, India", code: "IN" },
                    { name: "Mumbai, India", code: "IN" },
                    { name: "London, UK", code: "GB" },
                  ].map((city) => (
                    <button
                      key={city.name}
                      type="button"
                      onClick={() => {
                        setLocation(city.name, false, city.code);
                        setCountry(city.code);
                        const cm = getCatalogCountryMeta(city.code);
                        toast.success(`Location set to "${city.name}"`, {
                          description: `Country & Currency set to ${cm.name} (${cm.currencyCode} ${cm.currencySymbol})`,
                        });
                        setLocationDialogOpen(false);
                      }}
                      className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-muted/60 hover:bg-amber-500/15 hover:text-amber-700 border border-border/50 transition-colors cursor-pointer"
                    >
                      {city.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
