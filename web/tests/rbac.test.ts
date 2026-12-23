import { describe, expect, it } from "vitest";
import { roleHomePath } from "@/lib/auth/guards";
import { StatusBadge } from "@/components/StatusBadge";

describe("Role-based routing guards & UI safety", () => {
  it("routes each verified role to its dedicated portal", () => {
    expect(roleHomePath("student")).toBe("/student/dashboard");
    expect(roleHomePath("teacher")).toBe("/teacher/dashboard");
    expect(roleHomePath("admin")).toBe("/admin/dashboard");
  });

  it("renders StatusBadge safely even when Firestore status fields are missing", () => {
    const elUndefined = StatusBadge({ status: undefined });
    const elNull = StatusBadge({ status: null });
    const elRescheduled = StatusBadge({ status: "rescheduled" });
    expect(elUndefined.props.children).toBe("unknown");
    expect(elNull.props.children).toBe("unknown");
    expect(elRescheduled.props.children).toBe("Reschedule requested");
  });
});
