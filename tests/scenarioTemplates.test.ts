import { describe, expect, it } from "vitest";
import { PROJECT_SCENARIO_VALUES, SCENARIO_TEMPLATES } from "@/lib/templates/scenarioTemplates";

describe("general scenario templates", () => {
  it("provides six unique general-purpose templates", () => {
    expect(SCENARIO_TEMPLATES.length).toBe(6);
    expect(new Set(SCENARIO_TEMPLATES.map((template) => template.id)).size).toBe(6);
    expect(SCENARIO_TEMPLATES.map((template) => template.id).sort()).toEqual(
      ["COMPETITION", "EXAM_PREP", "JOB_HUNT", "LIFE_MILESTONE", "THESIS", "WORK_PROJECT"].sort(),
    );
  });

  it("maps every template onto an existing ProjectScenario enum value", () => {
    for (const template of SCENARIO_TEMPLATES) {
      expect(PROJECT_SCENARIO_VALUES).toContain(template.scenario);
      expect(template.label.trim().length).toBeGreaterThan(0);
      expect(template.phaseHint.trim().length).toBeGreaterThan(0);
      expect(template.goalHint.trim().length).toBeGreaterThan(0);
      expect(template.firstAction.trim().length).toBeGreaterThan(0);
    }
  });

  it("keeps the database enum untouched", () => {
    expect([...PROJECT_SCENARIO_VALUES].sort()).toEqual(["COMPETITION", "COURSE_DESIGN", "INNOVATION", "LAB_TASK", "RESEARCH"].sort());
  });
});
