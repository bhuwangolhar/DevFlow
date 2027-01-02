import { useId, useState } from 'react';
import { Textarea } from '@/components/form-controls';
import { Button } from '@/components/ui/button';

export function CommentBox({
  label,
  busy,
  onSubmit,
  onCancel,
}: {
  label: string;
  busy: boolean;
  onSubmit: (body: string) => void;
  onCancel: () => void;
}) {
  const [body, setBody] = useState('');
  const id = useId();

  return (
    <form
      className="space-y-2 font-sans"
      onSubmit={(event) => {
        event.preventDefault();
        if (body.trim()) onSubmit(body);
      }}
    >
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <Textarea
        id={id}
        className="min-h-20"
        placeholder={label}
        maxLength={20_000}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        autoFocus
      />
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={busy || !body.trim()}>
          Post
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
