import { TestBed } from '@angular/core/testing';
import { InventoryStore } from '@application/state/inventory.store';
import { StorageHealth } from '@domain/ports/storage-health';
import { FakeStorageHealth } from '../../../testing/stores';
import { featureProviders } from '../../testing/feature-fixtures';
import { ItemWizard } from './item-wizard';

describe('ItemWizard opening balance', () => {
  async function setup() {
    TestBed.configureTestingModule({ providers: featureProviders() });
    const fixture = TestBed.createComponent(ItemWizard);
    fixture.componentRef.setInput('open', true);
    await fixture.whenStable();
    const wizard = fixture.componentInstance as any;
    for (let i = 0; wizard.current() !== 'opening'; i++) wizard.step.set(i);
    wizard.setHasStock(true);
    wizard.patchOpening(wizard.opening()[0].id, { warehouseId: 'wh-a', quantity: 5 });
    return { wizard };
  }

  it('starts with today and accepts an earlier date', async () => {
    const { wizard } = await setup();
    expect(wizard.openingDate()).toBe(wizard.today);
    wizard.openingDate.set('2026-01-01');
    expect(wizard.blocker()).toBeNull();
  });

  it.each(['', '2999-01-01'])('rejects the opening date "%s"', async (date) => {
    const { wizard } = await setup();
    wizard.openingDate.set(date);
    expect(wizard.blocker()).not.toBeNull();
  });

  it('does not create a card with opening stock while changes cannot be saved', async () => {
    const { wizard } = await setup();
    (TestBed.inject(StorageHealth) as FakeStorageHealth).saving = false;
    wizard.save();
    expect(TestBed.inject(InventoryStore).all()).toHaveLength(0);
  });
});
