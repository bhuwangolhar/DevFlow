import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';

export function ConfirmDelete({
  name,
  action = 'Delete',
  onConfirm,
}: {
  name: string;
  action?: string;
  onConfirm: () => void;
}) {
  return (
    <Dialog>
      <DialogTrigger
        render={<Button variant="destructive" size="sm" aria-label={`${action} ${name}`} />}
      >
        {action}
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>
          {action} {name}?
        </DialogTitle>
        <DialogDescription>This cannot be undone.</DialogDescription>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
          <DialogClose render={<Button variant="destructive" />} onClick={onConfirm}>
            Confirm
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
