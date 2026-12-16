import React from "react";
import { BookingsCalendarManagementPage } from "@/components/sales/bookings-calendar-management-page";

export const metadata = {
  title: "Bookings & Meetings Calendar | Workspace",
  description: "View all bookings and meeting requests on calendar and configure slot duration & capacity.",
};

export default function WorkspaceSalesBookingsCalendarPage() {
  return <BookingsCalendarManagementPage scope="workspace" />;
}
