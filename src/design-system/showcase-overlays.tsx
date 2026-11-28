import {
  AlertDialog,
  Autocomplete,
  Button,
  Calendar,
  ComboBox,
  DateField,
  DatePicker,
  Drawer,
  Dropdown,
  Input,
  Label,
  ListBox,
  Modal,
  Popover,
  SearchField,
  Sheet,
  Tooltip,
  toast,
  useFilter,
} from "@heroui/react";

export function Overlays() {
  const modalExamples = [
    { variant: "opaque", size: "xs" },
    { variant: "blur", size: "sm" },
    { variant: "transparent", size: "md" },
    { variant: "opaque", size: "lg" },
    { variant: "opaque", size: "cover" },
    { variant: "opaque", size: "full" },
  ] as const;

  const { contains } = useFilter({ sensitivity: "base" });

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        {modalExamples.map(({ variant, size }) => (
          <Modal key={size}>
            <Button variant="secondary">{`Modal · ${size} ${variant}`}</Button>
            <Modal.Backdrop isDismissable variant={variant}>
              <Modal.Container size={size}>
                <Modal.Dialog>
                  <Modal.CloseTrigger />
                  <Modal.Header>
                    <Modal.Heading>End this session?</Modal.Heading>
                  </Modal.Header>
                  <Modal.Body>
                    <p>You can start another session when you’re ready.</p>
                  </Modal.Body>
                  <Modal.Footer>
                    <Button slot="close">Keep working</Button>
                  </Modal.Footer>
                </Modal.Dialog>
              </Modal.Container>
            </Modal.Backdrop>
          </Modal>
        ))}
        <Popover>
          <Button variant="secondary">Popover</Button>
          <Popover.Content className="max-w-64">
            <Popover.Arrow />
            <Popover.Dialog>
              <Popover.Heading>Focus mode</Popover.Heading>
              <p className="mt-2">Choose how often Buddy checks in.</p>
            </Popover.Dialog>
          </Popover.Content>
        </Popover>
        <Tooltip delay={0}>
          <Button variant="outline">Tooltip</Button>
          <Tooltip.Content showArrow>
            <Tooltip.Arrow />A short hint.
          </Tooltip.Content>
        </Tooltip>
        <Tooltip isDisabled>
          <Button variant="outline">Disabled tooltip</Button>
          <Tooltip.Content>A hidden hint.</Tooltip.Content>
        </Tooltip>

        <AlertDialog>
          <Button variant="secondary">Alert dialog</Button>
          <AlertDialog.Backdrop>
            <AlertDialog.Container size="sm">
              <AlertDialog.Dialog>
                <AlertDialog.Header>
                  <AlertDialog.Heading>Discard this draft?</AlertDialog.Heading>
                </AlertDialog.Header>
                <AlertDialog.Body>
                  <p>You can keep editing the practice draft.</p>
                </AlertDialog.Body>
                <AlertDialog.Footer>
                  <Button slot="close" variant="secondary">
                    Keep editing
                  </Button>
                  <Button slot="close" variant="danger">
                    Discard draft
                  </Button>
                </AlertDialog.Footer>
              </AlertDialog.Dialog>
            </AlertDialog.Container>
          </AlertDialog.Backdrop>
        </AlertDialog>
        <Dropdown>
          <Button variant="secondary">Dropdown menu</Button>
          <Dropdown.Popover>
            <Dropdown.Menu
              aria-label="Session actions"
              onAction={(key) => toast(`Selected ${key}`)}
            >
              <Dropdown.Item id="view notes">View notes</Dropdown.Item>
              <Dropdown.Item id="change mode">Change mode</Dropdown.Item>
            </Dropdown.Menu>
          </Dropdown.Popover>
        </Dropdown>
        <Drawer>
          <Button variant="secondary">Drawer</Button>
          <Drawer.Backdrop>
            <Drawer.Content placement="right">
              <Drawer.Dialog>
                <Drawer.CloseTrigger />
                <Drawer.Header>
                  <Drawer.Heading>Session details</Drawer.Heading>
                </Drawer.Header>
                <Drawer.Body>
                  <p>Reading session · 25 minutes</p>
                </Drawer.Body>
              </Drawer.Dialog>
            </Drawer.Content>
          </Drawer.Backdrop>
        </Drawer>
        <Sheet>
          <Sheet.Trigger>
            <Button variant="secondary">Sheet</Button>
          </Sheet.Trigger>
          <Sheet.Backdrop>
            <Sheet.Content className="mx-auto max-w-sm">
              <Sheet.Dialog>
                <Sheet.Handle />
                <Sheet.CloseTrigger />
                <Sheet.Header>
                  <Sheet.Heading>Take a break</Sheet.Heading>
                </Sheet.Header>
                <Sheet.Body>
                  <p>Give yourself a minute before the next session.</p>
                </Sheet.Body>
                <Sheet.Footer>
                  <Sheet.Close>
                    <Button variant="secondary">Done</Button>
                  </Sheet.Close>
                </Sheet.Footer>
              </Sheet.Dialog>
            </Sheet.Content>
          </Sheet.Backdrop>
        </Sheet>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <ComboBox fullWidth>
          <Label>ComboBox · Routine</Label>
          <ComboBox.InputGroup>
            <Input placeholder="Type a routine" />
            <ComboBox.Trigger />
          </ComboBox.InputGroup>
          <ComboBox.Popover>
            <ListBox>
              <ListBox.Item id="read" textValue="Read">
                Read
              </ListBox.Item>
              <ListBox.Item id="write" textValue="Write">
                Write
              </ListBox.Item>
            </ListBox>
          </ComboBox.Popover>
        </ComboBox>
        <Autocomplete fullWidth placeholder="Choose a cue">
          <Label>Autocomplete · Cue</Label>
          <Autocomplete.Trigger>
            <Autocomplete.Value />
            <Autocomplete.Indicator />
          </Autocomplete.Trigger>
          <Autocomplete.Popover>
            <Autocomplete.Filter filter={contains}>
              <SearchField aria-label="Filter cues" variant="secondary">
                <SearchField.Group>
                  <SearchField.SearchIcon />
                  <SearchField.Input placeholder="Search cues" />
                </SearchField.Group>
              </SearchField>
              <ListBox>
                <ListBox.Item id="stretch" textValue="Stretch">
                  Stretch
                </ListBox.Item>
                <ListBox.Item id="breathe" textValue="Breathe">
                  Breathe
                </ListBox.Item>
              </ListBox>
            </Autocomplete.Filter>
          </Autocomplete.Popover>
        </Autocomplete>
        <DatePicker>
          <Label>DatePicker · Routine date</Label>
          <DateField.Group fullWidth>
            <DateField.Input>
              {(segment) => <DateField.Segment segment={segment} />}
            </DateField.Input>
            <DateField.Suffix>
              <DatePicker.Trigger aria-label="Open routine calendar">
                <DatePicker.TriggerIndicator />
              </DatePicker.Trigger>
            </DateField.Suffix>
          </DateField.Group>
          <DatePicker.Popover>
            <Calendar aria-label="Routine date">
              <Calendar.Header>
                <Calendar.NavButton slot="previous" />
                <Calendar.Heading />
                <Calendar.NavButton slot="next" />
              </Calendar.Header>
              <Calendar.Grid>
                <Calendar.GridHeader>
                  {(day) => <Calendar.HeaderCell>{day}</Calendar.HeaderCell>}
                </Calendar.GridHeader>
                <Calendar.GridBody>{(date) => <Calendar.Cell date={date} />}</Calendar.GridBody>
              </Calendar.Grid>
            </Calendar>
          </DatePicker.Popover>
        </DatePicker>
      </div>
    </>
  );
}
