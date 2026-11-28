import {
  Accordion,
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  Checkbox,
  Chip,
  Description,
  FieldError,
  Form,
  Input,
  Kbd,
  Label,
  Link,
  ListBox,
  ProgressBar,
  Radio,
  RadioGroup,
  Select,
  Separator,
  Skeleton,
  Slider,
  Spinner,
  Surface,
  Switch,
  Tabs,
  TextArea,
  TextField,
  toast,
} from "@heroui/react";
import type { ComponentProps, ReactNode } from "react";

const sizes = ["sm", "md", "lg"] as const;
const colors = ["default", "accent", "success", "warning", "danger"] as const;
const badgeCounts = [1, 2, 12, undefined, 99];
const surfaces = ["default", "secondary", "tertiary", "transparent"] as const;
const fieldVariants = ["primary", "secondary"] as const;

export function Actions() {
  const variants = [
    "primary",
    "secondary",
    "tertiary",
    "outline",
    "ghost",
    "danger",
    "danger-soft",
  ] as const;
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        {variants.map((variant) => (
          <Button className="capitalize" key={variant} variant={variant}>
            {variant.replace("-", " ")}
          </Button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {sizes.map((size) => (
          <Button key={size} size={size}>
            {size.toUpperCase()}
          </Button>
        ))}
        <Button isDisabled>Disabled</Button>
        <Button isPending variant="secondary">
          <Spinner color="current" size="sm" /> Pending
        </Button>
        <Link href="#fields">
          See fields <Link.Icon />
        </Link>
        <Link href="#fields" isDisabled>
          Disabled link
        </Link>
        <Kbd>
          <Kbd.Content>Tab</Kbd.Content>
        </Kbd>
      </div>
      <ButtonPhysics />
      <ButtonOptions />
      <div
        className="rounded-control-lg border-foreground bg-surface grid items-end gap-3 border-2 p-4 sm:grid-cols-[auto_minmax(0,1fr)]"
        id="keyboard-focus"
      >
        <Button onPress={() => document.getElementById("keyboard-preview")?.focus()}>
          Focus preview
        </Button>
        <TextField>
          <Label>Keyboard input</Label>
          <Input fullWidth id="keyboard-preview" placeholder="Try Tab or Shift + Tab" />
        </TextField>
      </div>
    </>
  );
}

export function Surfaces() {
  return (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {surfaces.map((variant) => (
          <Card key={variant} variant={variant}>
            <Card.Header>
              <Card.Title className="capitalize">{variant} card</Card.Title>
              <Card.Description>Session notes</Card.Description>
            </Card.Header>
            <Card.Content>25 minutes of reading.</Card.Content>
          </Card>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {surfaces.map((variant) => (
          <Surface className="px-3 py-4 font-bold capitalize" key={variant} variant={variant}>
            {variant} surface
          </Surface>
        ))}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="grid content-start gap-3">
          <h3 className="font-display text-h3 font-bold">Chip</h3>
          {(["primary", "secondary", "tertiary", "soft"] as const).map((variant) => (
            <div className="flex flex-wrap items-center gap-2" key={variant}>
              {colors.map((color, index) => (
                <Chip
                  className="capitalize"
                  color={color}
                  key={color}
                  size={sizes[index % sizes.length]}
                  variant={variant}
                >
                  {color}
                </Chip>
              ))}
              <span className="text-muted text-small">{variant}</span>
            </div>
          ))}
        </div>
        <div className="grid content-start gap-3">
          <h3 className="font-display text-h3 font-bold">Avatar and Badge</h3>
          {(["primary", "secondary", "soft"] as const).map((variant) => (
            <Surface
              className="flex flex-wrap items-center gap-x-6 gap-y-3 p-2"
              key={variant}
              variant={variant === "soft" ? "secondary" : "transparent"}
            >
              {colors.map((color, index) => {
                const count = badgeCounts[index];

                return (
                  <Badge.Anchor key={color}>
                    <Avatar
                      color={color}
                      size={sizes[index % sizes.length]}
                      variant={variant === "soft" ? "soft" : "default"}
                    >
                      <Avatar.Fallback>{color.slice(0, 2).toUpperCase()}</Avatar.Fallback>
                    </Avatar>
                    <Badge
                      aria-label={count === undefined ? "Reminder" : undefined}
                      color={color}
                      role={count === undefined ? "img" : undefined}
                      variant={variant}
                    >
                      {count}
                    </Badge>
                  </Badge.Anchor>
                );
              })}
              <span className="text-muted text-small">{variant}</span>
            </Surface>
          ))}
        </div>
      </div>
    </>
  );
}

export function Fields() {
  return (
    <>
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {fieldVariants.map((variant) => (
          <TextField key={variant} name={`name-${variant}`}>
            <Label>{variant === "primary" ? "Display name" : "Buddy’s name"}</Label>
            <Input fullWidth placeholder="Enter a name" variant={variant} />
            <Description>{variant} input</Description>
          </TextField>
        ))}
        <TextField defaultValue="friend@" isInvalid name="email" type="email">
          <Label>Email</Label>
          <Input fullWidth />
          <FieldError>Enter a complete email address.</FieldError>
        </TextField>
        <TextField defaultValue="Friend" isDisabled name="saved-name">
          <Label>Saved name</Label>
          <Input fullWidth />
        </TextField>
        {fieldVariants.map((variant) => (
          <TextField key={variant} name={`notes-${variant}`}>
            <Label>{variant === "primary" ? "Session notes" : "Routine notes"}</Label>
            <TextArea fullWidth placeholder="Write a note" rows={2} variant={variant} />
          </TextField>
        ))}
        <TextField isInvalid name="required-notes">
          <Label>Required notes</Label>
          <TextArea fullWidth rows={2} />
          <FieldError>Write a note to continue.</FieldError>
        </TextField>
        <TextField defaultValue="Read chapter three." isDisabled name="archived-notes">
          <Label>Archived notes</Label>
          <TextArea fullWidth rows={2} />
        </TextField>
        <ModeSelect label="Focus mode" variant="primary" />
        <ModeSelect label="Routine mode" variant="secondary" />
        <ModeSelect isInvalid label="Required mode" variant="primary" />
        <ModeSelect isDisabled label="Saved mode" variant="primary" />
      </div>
      <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
        <div className="grid content-start gap-2">
          <h3 className="font-display text-h3 font-bold">Checkbox</h3>
          <ChoiceCheckbox label="Reminder" />
          <ChoiceCheckbox defaultSelected label="Music" variant="secondary" />
          <ChoiceCheckbox isIndeterminate label="Select all" />
          <ChoiceCheckbox isDisabled label="Unavailable" />
          <ChoiceCheckbox isInvalid label="Confirm setup">
            <FieldError>Confirm to continue.</FieldError>
          </ChoiceCheckbox>
        </div>
        <div className="grid content-start gap-2">
          <h3 className="font-display text-h3 font-bold">RadioGroup</h3>
          <RadioGroup defaultValue="15" variant="secondary">
            <Label>Duration</Label>
            <Radio value="15">
              <Radio.Content>
                <Radio.Control>
                  <Radio.Indicator />
                </Radio.Control>
                15 minutes
              </Radio.Content>
            </Radio>
            <Radio value="25">
              <Radio.Content>
                <Radio.Control>
                  <Radio.Indicator />
                </Radio.Control>
                25 minutes
              </Radio.Content>
            </Radio>
            <Radio isDisabled value="45">
              <Radio.Content>
                <Radio.Control>
                  <Radio.Indicator />
                </Radio.Control>
                45 minutes
              </Radio.Content>
            </Radio>
          </RadioGroup>
          <RadioGroup isInvalid>
            <Label>Break</Label>
            <Radio value="5">
              <Radio.Content>
                <Radio.Control>
                  <Radio.Indicator />
                </Radio.Control>
                5 minutes
              </Radio.Content>
            </Radio>
            <FieldError>Choose a break length.</FieldError>
          </RadioGroup>
        </div>
        <div className="grid content-start gap-3">
          <h3 className="font-display text-h3 font-bold">Switch</h3>
          {sizes.map((size) => (
            <Switch defaultSelected={size === "md"} key={size} size={size}>
              <Switch.Content>
                <Switch.Control>
                  <Switch.Thumb />
                </Switch.Control>
                {size.toUpperCase()}
              </Switch.Content>
            </Switch>
          ))}
          <Switch isDisabled>
            <Switch.Content>
              <Switch.Control>
                <Switch.Thumb />
              </Switch.Control>
              Unavailable
            </Switch.Content>
          </Switch>
          <Switch isInvalid>
            <Switch.Content>
              <Switch.Control>
                <Switch.Thumb />
              </Switch.Control>
              Enable alerts
            </Switch.Content>
            <Description>Alerts are required.</Description>
          </Switch>
        </div>
        <div className="grid content-start gap-3">
          <h3 className="font-display text-h3 font-bold">Slider</h3>
          <Slider defaultValue={40} maxValue={100}>
            <Label>Volume</Label>
            <Slider.Output />
            <Slider.Track>
              <Slider.Fill />
              <Slider.Thumb />
            </Slider.Track>
          </Slider>
          <Slider defaultValue={25} isDisabled maxValue={100}>
            <Label>Saved volume</Label>
            <Slider.Output />
            <Slider.Track>
              <Slider.Fill />
              <Slider.Thumb />
            </Slider.Track>
          </Slider>
          <div className="grid grid-cols-2 gap-2">
            <Slider className="h-36" defaultValue={65} maxValue={100} orientation="vertical">
              <Label>Level</Label>
              <Slider.Output />
              <Slider.Track>
                <Slider.Fill />
                <Slider.Thumb />
              </Slider.Track>
            </Slider>
            <Slider
              className="h-36"
              defaultValue={45}
              isDisabled
              maxValue={100}
              orientation="vertical"
            >
              <Label>Saved level</Label>
              <Slider.Output />
              <Slider.Track>
                <Slider.Fill />
                <Slider.Thumb />
              </Slider.Track>
            </Slider>
          </div>
        </div>
      </div>
      <Form
        className="grid max-w-sm justify-items-start gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          toast.success("Example submitted");
        }}
      >
        <TextField isRequired name="goal">
          <Label>Session goal</Label>
          <Input fullWidth placeholder="Read one chapter" />
          <FieldError />
        </TextField>
        <Button type="submit" variant="outline">
          Test form validation
        </Button>
      </Form>
    </>
  );
}

function ChoiceCheckbox({
  label,
  children,
  ...props
}: Omit<ComponentProps<typeof Checkbox>, "children"> & { label: string; children?: ReactNode }) {
  return (
    <Checkbox {...props}>
      <Checkbox.Content>
        <Checkbox.Control>
          <Checkbox.Indicator />
        </Checkbox.Control>
        {label}
      </Checkbox.Content>
      {children}
    </Checkbox>
  );
}

function ModeSelect({ label, ...props }: ComponentProps<typeof Select> & { label: string }) {
  return (
    <Select fullWidth placeholder="Choose a mode" {...props}>
      <Label>{label}</Label>
      <Select.Trigger>
        <Select.Value />
        <Select.Indicator />
      </Select.Trigger>
      <Select.Popover>
        <ListBox>
          <ListBox.Item id="relaxed" textValue="Relaxed">
            Relaxed
            <ListBox.ItemIndicator />
          </ListBox.Item>
          <ListBox.Item id="focused" textValue="Focused">
            Focused
            <ListBox.ItemIndicator />
          </ListBox.Item>
          <ListBox.Item id="locked" textValue="Locked in">
            Locked in
            <ListBox.ItemIndicator />
          </ListBox.Item>
        </ListBox>
      </Select.Popover>
      <FieldError>Choose a mode to continue.</FieldError>
    </Select>
  );
}

export function Navigation() {
  return (
    <>
      <div className="grid gap-6 sm:grid-cols-2">
        {(["primary", "secondary"] as const).map((variant) => (
          <Tabs key={variant} variant={variant}>
            <Tabs.ListContainer>
              <Tabs.List aria-label={`${variant} session tabs`}>
                <Tabs.Tab id="today">
                  Today
                  <Tabs.Indicator />
                </Tabs.Tab>
                <Tabs.Tab id="history">
                  History
                  <Tabs.Indicator />
                </Tabs.Tab>
                <Tabs.Tab id="shared" isDisabled>
                  Shared
                  <Tabs.Indicator />
                </Tabs.Tab>
              </Tabs.List>
            </Tabs.ListContainer>
            <Tabs.Panel className="py-2" id="today">
              Your next session starts at 2 pm.
            </Tabs.Panel>
            <Tabs.Panel className="py-2" id="history">
              Your last session ran for 25 minutes.
            </Tabs.Panel>
            <Tabs.Panel id="shared">Shared sessions aren’t available.</Tabs.Panel>
          </Tabs>
        ))}
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        {(["default", "surface"] as const).map((variant) => (
          <Accordion defaultExpandedKeys={["start"]} key={variant} variant={variant}>
            <Accordion.Item id="start">
              <Accordion.Heading>
                <Accordion.Trigger>
                  Getting started
                  <Accordion.Indicator />
                </Accordion.Trigger>
              </Accordion.Heading>
              <Accordion.Panel>
                <Accordion.Body>Choose a goal and set aside time for it.</Accordion.Body>
              </Accordion.Panel>
            </Accordion.Item>
            <Accordion.Item id="breaks">
              <Accordion.Heading>
                <Accordion.Trigger>
                  Taking breaks
                  <Accordion.Indicator />
                </Accordion.Trigger>
              </Accordion.Heading>
              <Accordion.Panel>
                <Accordion.Body>Pause between sessions when you need a break.</Accordion.Body>
              </Accordion.Panel>
            </Accordion.Item>
            <Accordion.Item id="archive" isDisabled>
              <Accordion.Heading>
                <Accordion.Trigger>
                  Archive
                  <Accordion.Indicator />
                </Accordion.Trigger>
              </Accordion.Heading>
              <Accordion.Panel>
                <Accordion.Body>Archived sessions appear here.</Accordion.Body>
              </Accordion.Panel>
            </Accordion.Item>
          </Accordion>
        ))}
      </div>
      <div className="grid gap-2">
        {(["default", "secondary", "tertiary"] as const).map((variant) => (
          <div className="flex items-center gap-3" key={variant}>
            <span className="w-24 shrink-0 capitalize">{variant}</span>
            <Separator className="h-5" orientation="vertical" variant={variant} />
            <Separator className="flex-1" variant={variant} />
          </div>
        ))}
      </div>
    </>
  );
}

const messages = {
  default: ["Session summary", "Your last session ran for 25 minutes."],
  accent: ["Routine ready", "You can start your reading routine."],
  success: ["Goal completed", "Your session was added to your activity."],
  warning: ["Connection lost", "Some actions will resume when you’re online."],
  danger: ["Screen sharing ended", "Share your screen again to resume."],
} as const;

export function Feedback() {
  return (
    <>
      <div className="grid gap-6 sm:grid-cols-2">
        <div className="grid content-start gap-3">
          <h3 className="font-display text-h3 font-bold">Alert and Toast</h3>
          {colors.map((status) => {
            const [title, description] = messages[status];
            return (
              <Alert key={status} status={status}>
                <Alert.Indicator />
                <Alert.Content>
                  <Alert.Title>{title}</Alert.Title>
                  <Alert.Description>{description}</Alert.Description>
                </Alert.Content>
              </Alert>
            );
          })}
          <fieldset className="flex flex-wrap gap-2">
            <legend className="sr-only">Toast examples</legend>
            {colors.map((variant) => {
              const [title, description] = messages[variant];
              return (
                <Button
                  className="capitalize"
                  key={variant}
                  onPress={() => toast(title, { description, variant })}
                  size="sm"
                  variant="outline"
                >
                  {variant} toast
                </Button>
              );
            })}
          </fieldset>
        </div>
        <div className="grid content-start gap-4">
          <h3 className="font-display text-h3 font-bold">ProgressBar and Spinner</h3>
          {colors.map((color, index) => (
            <ProgressBar
              color={color}
              key={color}
              size={sizes[index % sizes.length]}
              value={25 + index * 15}
            >
              <Label className="capitalize">{color}</Label>
              <ProgressBar.Output />
              <ProgressBar.Track>
                <ProgressBar.Fill />
              </ProgressBar.Track>
            </ProgressBar>
          ))}
          <ProgressBar isIndeterminate>
            <Label>Indeterminate</Label>
            <ProgressBar.Track>
              <ProgressBar.Fill />
            </ProgressBar.Track>
          </ProgressBar>
          <div className="flex flex-wrap items-center gap-4">
            {(["current", "accent", "success", "warning", "danger"] as const).map(
              (color, index) => (
                <Spinner
                  aria-label={`${color} spinner`}
                  color={color}
                  key={color}
                  size={index === 3 ? "xl" : sizes[index % sizes.length]}
                />
              ),
            )}
          </div>
        </div>
      </div>
      <div className="grid gap-3">
        <h3 className="font-display text-h3 font-bold">Skeleton</h3>
        <div className="flex flex-wrap gap-4">
          {(["shimmer", "pulse", "none"] as const).map((animation) => (
            <div className="grid min-w-24 flex-1 gap-2" key={animation}>
              <Skeleton aria-hidden="true" animationType={animation} className="h-8" />
              <Skeleton aria-hidden="true" animationType={animation} className="h-3 w-3/4" />
              <span className="text-muted text-small capitalize">{animation}</span>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

function ArrowGlyph() {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={2.2}
      viewBox="0 0 24 24"
    >
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}

/**
 * Round-2 playful treatments (owner item 1). Hover each button to feel it;
 * the pinned states show rest, hover and pressed side by side.
 * Recommendation: Option B (wipe). It is the only one that needs no markup,
 * works with icons and long labels, and reads in both themes — so it is the
 * primary default. A is the most award-like but needs a wrapped label; C is
 * the bounciest, best kept for the big CTA.
 */
function ButtonOptions() {
  return (
    <div className="grid gap-4">
      <p className="text-small font-bold">
        Round 2 options: hover to feel each treatment (pinned rest / hover / pressed)
      </p>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-control-lg grid content-start gap-3 border-2 border-dashed border-[var(--border)] p-4">
          <p className="text-small font-bold">Option A — Roll: label slides up, copy slides in</p>
          <div className="flex flex-wrap items-center gap-3">
            <Button className="btn-roll">
              <span className="roll">
                <span>Meet Buddy</span>
                <span aria-hidden="true">Meet Buddy</span>
              </span>
              <ArrowGlyph />
            </Button>
            <Button className="btn-roll is-hovered">
              <span className="roll">
                <span>Meet Buddy</span>
                <span aria-hidden="true">Meet Buddy</span>
              </span>
              <ArrowGlyph />
            </Button>
            <Button className="btn-roll is-pressed">
              <span className="roll">
                <span>Meet Buddy</span>
                <span aria-hidden="true">Meet Buddy</span>
              </span>
              <ArrowGlyph />
            </Button>
          </div>
          <p className="text-small text-muted">
            Needs a wrapped label; best for short CTAs. Most award-like.
          </p>
        </div>
        <div className="rounded-control-lg grid content-start gap-3 border-2 border-dashed border-[var(--border)] p-4">
          <p className="text-small font-bold">
            Option B — Wipe: peel fill sweeps in (recommended, now the primary default)
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Button>
              Meet Buddy
              <ArrowGlyph />
            </Button>
            <Button className="is-hovered">
              Meet Buddy
              <ArrowGlyph />
            </Button>
            <Button className="is-pressed">
              Meet Buddy
              <ArrowGlyph />
            </Button>
          </div>
          <p className="text-small text-muted">
            One class, no markup, icon-safe, AA in both themes. Applied to every primary button.
          </p>
        </div>
        <div className="rounded-control-lg grid content-start gap-3 border-2 border-dashed border-[var(--border)] p-4">
          <p className="text-small font-bold">Option C — Jelly: squash-and-stretch spring</p>
          <div className="flex flex-wrap items-center gap-3">
            <Button className="btn-jelly">Meet Buddy</Button>
            <Button className="btn-jelly is-hovered">Meet Buddy</Button>
            <Button className="btn-jelly is-pressed">Meet Buddy</Button>
          </div>
          <p className="text-small text-muted">
            Bounciest; hover to feel it. Best kept for the big CTA, not forms.
          </p>
        </div>
      </div>
    </div>
  );
}

/**
 * Before/after for the button physics. "Before" pins the old behaviour
 * (static shadow, uniform scale on press, no lift) with inline overrides so
 * the difference can be felt side by side; "After" is the live component.
 */
function ButtonPhysics() {
  const before = {
    translate: "none",
    scale: "none",
    transition: "background-color 100ms ease-out",
    boxShadow: "3px 3px 0 var(--print-ink)",
  } as const;
  return (
    <div className="rounded-control-lg grid gap-4 border-2 border-dashed border-[var(--border)] p-4 sm:grid-cols-2">
      <div className="grid content-start gap-3">
        <p className="text-small font-bold">Before: colour change only</p>
        <div className="flex flex-wrap items-center gap-3">
          <Button style={before}>Meet Buddy</Button>
          <Button style={{ ...before, boxShadow: "none" }} variant="secondary">
            Secondary
          </Button>
        </div>
      </div>
      <div className="grid content-start gap-3">
        <p className="text-small font-bold">
          After: lift with a growing print, spring, squash on press, icon nudge
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <Button>
            Meet Buddy
            <ArrowGlyph />
          </Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="outline">
            Outline
            <ArrowGlyph />
          </Button>
          <Button variant="ghost">Ghost</Button>
        </div>
      </div>
    </div>
  );
}
