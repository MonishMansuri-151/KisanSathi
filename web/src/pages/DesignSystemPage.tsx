import { useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Select,
  Spinner,
} from '../components/ui';

const sampleCountryCodes = [
  { value: '+91', label: 'India (+91)' },
  { value: '+1', label: 'United States (+1)' },
];

export function DesignSystemPage() {
  const [phoneInput, setPhoneInput] = useState('');
  const [countryCode, setCountryCode] = useState('+91');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-ink-primary sm:text-2xl">
          KisanSathi UI Design System
        </h1>
        <p className="mt-1 text-sm text-ink-secondary">
          Sober, high-contrast, mobile-first components built for clarity in the field.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Color Palette</CardTitle>
          <CardDescription>
            Warm off-white surface, white cards, forest green primary, and neutral grey borders.
          </CardDescription>
        </CardHeader>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-md border border-border-subtle p-3">
            <div className="h-10 rounded border border-border-subtle bg-forest-700" />
            <p className="mt-2 text-xs font-semibold text-ink-primary">Forest Primary</p>
            <p className="text-xs text-ink-muted">#1B5E20</p>
          </div>
          <div className="rounded-md border border-border-subtle p-3">
            <div className="h-10 rounded border border-border-subtle bg-forest-50" />
            <p className="mt-2 text-xs font-semibold text-ink-primary">Soft Green</p>
            <p className="text-xs text-ink-muted">#EDF7EE</p>
          </div>
          <div className="rounded-md border border-border-subtle p-3">
            <div className="h-10 rounded border border-border-subtle bg-surface-page" />
            <p className="mt-2 text-xs font-semibold text-ink-primary">Page Surface</p>
            <p className="text-xs text-ink-muted">#F8F9F6</p>
          </div>
          <div className="rounded-md border border-border-subtle p-3">
            <div className="h-10 rounded border border-border-subtle bg-surface-card" />
            <p className="mt-2 text-xs font-semibold text-ink-primary">Card Surface</p>
            <p className="text-xs text-ink-muted">#FFFFFF</p>
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Buttons &amp; Badges</CardTitle>
          <CardDescription>
            Touch-friendly controls (minimum 44px height) with clear disabled and loading states.
          </CardDescription>
        </CardHeader>
        <div className="mt-4 space-y-4">
          <div className="flex flex-wrap gap-2.5">
            <Button variant="primary">Primary Action</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="outline">Outline</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger">Danger</Button>
            <Button variant="primary" isLoading>
              Loading
            </Button>
            <Button variant="outline" disabled>
              Disabled
            </Button>
          </div>

          <div className="flex flex-wrap gap-2">
            <Badge variant="neutral">Neutral</Badge>
            <Badge variant="success">Verified</Badge>
            <Badge variant="warning">Pending</Badge>
            <Badge variant="danger">Action Needed</Badge>
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Form Controls</CardTitle>
          <CardDescription>
            Accessible inputs and selects with helper text and validation states.
          </CardDescription>
        </CardHeader>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Select
            label="Country Code"
            options={sampleCountryCodes}
            value={countryCode}
            onChange={(e) => setCountryCode(e.target.value)}
            helperText="Default country selector pattern"
          />
          <Input
            label="Phone Number"
            type="tel"
            placeholder="9876543210"
            value={phoneInput}
            onChange={(e) => setPhoneInput(e.target.value)}
            helperText="10-digit mobile number"
          />
          <Input
            label="Input With Error"
            defaultValue="123"
            error="Please enter a valid 6-digit verification code."
          />
          <Input
            label="Disabled Input"
            value="Read-only field"
            disabled
          />
        </div>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Feedback, Loading &amp; Empty States</CardTitle>
          <CardDescription>
            Consistent inline alerts, spinners, and empty placeholders.
          </CardDescription>
        </CardHeader>
        <div className="mt-4 space-y-3">
          <Alert variant="info" title="Information">
            Helpful context shown cleanly without visual clutter.
          </Alert>
          <Alert variant="success" title="Success">
            Operation completed cleanly.
          </Alert>
          <Alert variant="warning" title="Caution">
            Check conditions carefully before proceeding.
          </Alert>
          <Alert variant="error" title="Error">
            Clear, user-friendly explanation of what went wrong.
          </Alert>

          <div className="rounded-md border border-border-subtle p-3">
            <Spinner label="Fetching data..." />
          </div>

          <EmptyState
            title="No items available yet"
            description="Empty states clearly communicate next actions without fake placeholder records."
            action={<Button variant="secondary">Primary Next Step</Button>}
          />
        </div>
      </Card>
    </div>
  );
}
