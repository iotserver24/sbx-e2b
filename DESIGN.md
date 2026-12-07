---
name: sbx Desktop
description: A focused Linux sandbox inventory and inspector.
colors:
  surface: "#f2f4ed"
  paper: "#fcfdf8"
  line: "#d9dfd4"
  ink: "#202d25"
  subtle: "#536157"
  forest: "#234535"
  rail: "#1c2b23"
  inspector: "#293b30"
  rail-focus: "#bee5a7"
  focus: "#326244"
  danger: "#933826"
  surface-dark: "#08080a"
  paper-dark: "#141417"
  line-dark: "#2a2a30"
  ink-dark: "#f2f2f4"
  subtle-dark: "#a6a6ae"
  accent-dark: "#e4e4e9"
typography:
  display:
    fontFamily: "Barlow, system-ui, sans-serif"
    fontSize: "42px"
    fontWeight: 700
    lineHeight: 1.07
    letterSpacing: "-.03em"
  inspector-title:
    fontFamily: "Barlow, system-ui, sans-serif"
    fontSize: "26px"
    fontWeight: 700
    lineHeight: 1.12
  body:
    fontFamily: "system-ui, sans-serif"
    fontSize: "14px"
  fixed-width:
    fontFamily: "ui-monospace, monospace"
rounded:
  panel: "12px"
  control: "7px"
  state: "5px"
spacing:
  action-gap: "8px"
  panel-gap: "18px"
components:
  primary-button:
    backgroundColor: "{colors.forest}"
    textColor: "#f9fff8"
    rounded: "{rounded.control}"
    padding: "8px 13px"
  panel:
    backgroundColor: "{colors.paper}"
    rounded: "{rounded.panel}"
---

# sbx Desktop design

## Overview

The interface presents Linux sandboxes as an inventory. One row takes focus in a matching inspector with the selected machine’s allocation, state, deadline, and available actions. A geometric stack drawing identifies the inspector without competing with its controls.

## Colors

Use paper inside panels and the pale green surface around them. The rail and inspector header are dark green rather than black. Forest green indicates the primary action; lime is for active and focused controls on the dark rail. Pair state colors with text such as **Running** or **Paused**. Use the danger color for confirmed destructive operations and errors.

The dark theme uses a neutral black ground (`#08080a`) with charcoal panels, light ink, and white-gray accents. Green is not a dark-theme surface color; it appears only in the light theme’s brand and in semantic status dots such as Running or Connected. Both themes use the same component language; only the surface values change.

## Typography

Use bundled Barlow Bold for page and section headings. The page title is 42px, dropping to 33px at 590px and below. Use the system sans serif for controls and body text, and fixed-width text for identifiers and countdown digits.

## Layout

The rail sits beside the workspace. Within it, the inventory and inspector sit side by side until 810px. At 1000px the rail, gaps, and rows tighten. At 810px the workspace panels stack; selecting a sandbox reveals the inspector and focuses its first enabled operation, or the heading if there is none. At 590px the rail becomes a compact top bar. The terminal view fills the remaining window beside the rail at every width, with its header and shortcut footer fixed and the terminal surface taking the rest.

## Elevation & Depth

Tonal contrast and single-pixel rules separate regions. The selected row gets a pale fill and an inset stroke. The confirmation dialog gains emphasis from its dimmed backdrop rather than a large shadow.

## Shapes

Panels use restrained 12px corners, controls 7px, and state labels 5px. Icons use a consistent line weight and are paired with labels for primary actions.

## Components

- **Inventory rows:** Show the flavor and its state together, and keep the selected treatment distinct from hover.
- **Inspector:** Use a dark heading, ruled configuration rows, then primary controls. Display a scheduled deadline only when E2B returns one. Paused machines show a preserved-state notice instead.
- **Account inputs:** Keep a visible label and adjacent validation feedback. API key inputs use password masking.
- **Confirmation dialogs:** Describe the consequence before offering the destructive action, and focus Cancel first.
- **Appearance controls:** Offer System, Light, and Dark as a pressed-state group. Show the active choice with a green fill and border. A single sun or moon button in the topbar switches between light and dark without leaving the current view.
- **SSH terminal:** Open SSH becomes a full-bleed workspace view that fills the area beside the rail, below the topbar. The header carries Back, the `root@sandbox-id` identity, the connected state, Copy, Paste, and Disconnect. Keep terminal text on a neutral black ground, show connection failures in place with Reconnect, and put the close shortcut in the footer. The page title block is omitted so the terminal keeps the height. Keyboard focus on its controls and the terminal surface uses a light gray ring.

## Do's and Don'ts

- Do keep the selected row, status counts, and inspector consistent after actions or refreshes.
- Do clearly identify sample data as demo mode.
- Don’t use color alone to communicate state or imply that a deadline is auto-pause when its policy is unknown.
