import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { DateInput } from '@/components/base/Inputs';
import { FormField } from '@/components/base/FormField';
import { MoneyInput } from '@/components/base/MoneyInput';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { editableInventoryItemStatuses, inventoryItemFormSchema, inventoryItemStatusLabels, type InventoryItemFormValues } from './inventoryItemSchemas';
import type { InventoryItem, InventoryItemInput } from '@/types/api';

export function InventoryItemForm({ initial, busy, onSubmit }: { initial?: InventoryItem; busy: boolean; onSubmit: (payload: InventoryItemInput) => void }) {
  const form = useForm<InventoryItemFormValues>({
    resolver: zodResolver(inventoryItemFormSchema),
    defaultValues: {
      external_item_id: initial?.external_item_id ?? '',
      sequence: initial?.sequence ?? '',
      old_plate: initial?.old_plate ?? '',
      old_plate_2: initial?.old_plate_2 ?? '',
      new_plate: initial?.new_plate ?? '',
      unit_text: initial?.unit_text ?? '',
      address_text: initial?.address_text ?? '',
      location_text: initial?.location_text ?? '',
      description: initial?.description ?? '',
      brand: initial?.brand ?? '',
      model: initial?.model ?? '',
      serial_number: initial?.serial_number ?? '',
      capacity: initial?.capacity ?? '',
      year: initial?.year ? String(initial.year) : '',
      notes: initial?.notes ?? '',
      source: initial?.source ?? '',
      used_value: initial?.used_value ?? '',
      new_value: initial?.new_value ?? '',
      status: (editableInventoryItemStatuses as readonly string[]).includes(initial?.status ?? '') ? (initial!.status as (typeof editableInventoryItemStatuses)[number]) : 'pending',
    },
  });

  return (
    <form className="grid gap-4" onSubmit={form.handleSubmit((values) => onSubmit(clean(values as unknown as InventoryItemInput, Boolean(initial))))}>
      <div className="grid gap-4 md:grid-cols-2">
        <FormField label="ID externo"><Input {...form.register('external_item_id')} /></FormField>
        <FormField label="Sequência"><Input {...form.register('sequence')} /></FormField>
        <FormField label="Placa antiga"><Input {...form.register('old_plate')} /></FormField>
        <FormField label="Placa antiga 2"><Input {...form.register('old_plate_2')} /></FormField>
        <FormField label="Placa nova"><Input {...form.register('new_plate')} /></FormField>
      </div>
      <FormField label="Descrição" error={form.formState.errors.description?.message}>
        <Input {...form.register('description')} />
      </FormField>
      <div className="grid gap-4 md:grid-cols-2">
        <FormField label="Marca"><Input {...form.register('brand')} /></FormField>
        <FormField label="Modelo"><Input {...form.register('model')} /></FormField>
        <FormField label="Número de série"><Input {...form.register('serial_number')} /></FormField>
        <FormField label="Capacidade"><Input {...form.register('capacity')} /></FormField>
        <FormField label="Ano" error={form.formState.errors.year?.message}><DateInput type="number" min={1900} max={2100} {...form.register('year')} /></FormField>
        <FormField label="Fonte de consulta"><Input {...form.register('source')} /></FormField>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <FormField label="Unidade"><Input {...form.register('unit_text')} /></FormField>
        <FormField label="Localização"><Input {...form.register('location_text')} /></FormField>
      </div>
      <FormField label="Endereço"><Input {...form.register('address_text')} /></FormField>
      <div className="grid gap-4 md:grid-cols-3">
        {(['used_value', 'new_value'] as const).map((name) => (
          <Controller
            key={name}
            control={form.control}
            name={name}
            render={({ field, fieldState }) => (
              <FormField label={name === 'used_value' ? 'Valor usado (R$)' : 'Valor novo (R$)'} error={fieldState.error?.message}>
                <MoneyInput
                  ref={field.ref}
                  value={field.value ?? ''}
                  onValueChange={field.onChange}
                  onBlur={(event) => {
                    field.onBlur();
                    // texto que não é valor chega vazio: avisa no próprio campo
                    if (event.currentTarget.validity.customError) form.setError(name, { message: 'Valor inválido. Use o formato 50.000,00.' });
                  }}
                />
              </FormField>
            )}
          />
        ))}
        <FormField label="Status">
          <select className="h-10 rounded-md border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" {...form.register('status')}>
            {editableInventoryItemStatuses.map((status) => <option key={status} value={status}>{inventoryItemStatusLabels[status]}</option>)}
          </select>
        </FormField>
      </div>
      <FormField label="Observações"><Input {...form.register('notes')} /></FormField>
      <Button loading={busy}>{initial ? 'Atualizar item' : 'Salvar item'}</Button>
    </form>
  );
}

/**
 * No cadastro, campos vazios não são enviados. Na edição, um campo esvaziado
 * vai como null para que o valor anterior seja apagado de fato.
 */
function clean(payload: InventoryItemInput, editing: boolean): InventoryItemInput {
  if (!editing) return Object.fromEntries(Object.entries(payload).filter(([, value]) => value !== undefined && value !== '')) as InventoryItemInput;
  const fields = Object.keys(inventoryItemFormSchema.shape) as (keyof InventoryItemInput)[];
  return Object.fromEntries(fields.filter((key) => key !== 'status' || payload.status).map((key) => {
    const value = payload[key];
    return [key, value === undefined || value === '' ? null : value];
  })) as InventoryItemInput;
}
