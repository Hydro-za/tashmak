'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { jobAction as runJobAction, addNote } from '@/lib/actions';
import { DESIGNER_NOTE_PREFIX } from '@/lib/instructions';
import { friendlyError } from '@/lib/labels';

export async function assignedJobAction(jobId: string, action: string, note?: string | null) {
  if (action === 'design_start' || action === 'production_start') {
    const sb = await createClient();
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return { ok: false, error: 'Please sign in again.' };
    const stage = action === 'design_start' ? 'design' : 'production';
    const { data, error } = await sb.from('job_assignments').select('id')
      .eq('job_id', jobId).eq('user_id', user.id).eq('stage', stage).eq('active', true).limit(1);
    if (error) return { ok: false, error: 'Could not verify this job assignment.' };
    if (!data?.length) return { ok: false, error: 'Only the employee assigned to this stage can accept and start this job.' };
  }
  const result = await runJobAction(jobId, action, note);
  // The designer's hand-over note is kept as a job note so the production team sees it on their screen.
  if (result.ok && action === 'design_complete' && note?.trim()) await addNote(jobId, DESIGNER_NOTE_PREFIX + note.trim().slice(0, 1900));
  revalidatePath('/jobs/' + jobId);
  revalidatePath('/my-jobs');
  return result;
}

export async function saveDesignerPrintNotes(jobId: string, notes: { itemId: string; note: string }[]) {
  if (!Array.isArray(notes) || notes.length > 100 || notes.some(n => !n.itemId || typeof n.note !== 'string' || n.note.length > 1000)) {
    return { ok: false, error: 'Please check the print placement notes.' };
  }
  const sb = await createClient();
  const { data, error } = await sb.rpc('save_designer_print_notes', {
    p_job: jobId,
    p_notes: notes.map(n => ({ item_id: n.itemId, note: n.note.trim() }))
  });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath('/jobs/' + jobId);
  revalidatePath('/my-jobs/' + jobId);
  return { ok: true, data };
}
