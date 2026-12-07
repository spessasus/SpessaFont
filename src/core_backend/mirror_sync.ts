import type { BasicSample } from "spessasynth_core";
import type { SampleCopyRef } from "../synth_host/protocol.ts";
import {
    copySampleData,
    getSampleData,
    type SampleData
} from "./sample_data.ts";
import type { BankDocument } from "./bank_document.ts";
import type { BankSnapshot, BankStore } from "./bank_store.ts";
import type { SynthClient } from "./synth_client.ts";
import { diffBankViews } from "./view_diff.ts";
import { getObjectId } from "../utils/object_id.ts";

/**
 * Keeps the session's mirror in the host up to date with the store: each commit becomes one
 * patch of the views that changed. New actions need no code here. The mirror holds the only copy
 * of the sample data, an action that gives a sample new audio sets it on the editor's sample,
 * and it is moved from there.
 */
export class MirrorSync {
    private readonly client: SynthClient;
    private readonly sessionId: number;
    private readonly document: BankDocument;
    private readonly store: BankStore;
    private snapshot: BankSnapshot;
    /**
     * The audio revision the mirror has of each sample. Kept for removed samples too, since
     * the mirror keeps their data for an undo.
     */
    private readonly sentRevisions = new Map<number, number>();
    /**
     * Pasted and duplicated samples, whose data the mirror copies from the source's mirror.
     */
    private readonly pendingCopies = new WeakMap<BasicSample, SampleCopyRef>();
    /**
     * Tells the mirror when one of the editor's samples is gone for good. A removed sample
     * stays in the history for an undo, so once nothing refers to it, it can never come back.
     */
    private readonly registry = new FinalizationRegistry<number>((id) => {
        this.sentRevisions.delete(id);
        this.registered.delete(id);
        this.collected.push(id);
        if (this.collected.length === 1) {
            queueMicrotask(() => {
                this.client.send({
                    type: "releaseSamples",
                    sessionId: this.sessionId,
                    ids: this.collected.splice(0)
                });
            });
        }
    });
    private readonly collected = new Array<number>();
    private readonly registered = new Set<number>();

    /**
     * Sends the first patch: the mirror was loaded from the same file, so it needs the
     * editor's order and zone order (the document sorts both on load) and bank info.
     */
    public constructor(
        client: SynthClient,
        sessionId: number,
        document: BankDocument,
        store: BankStore
    ) {
        this.client = client;
        this.sessionId = sessionId;
        this.document = document;
        this.store = store;
        this.snapshot = store.getSnapshot();
        const { views } = this.snapshot;
        for (const view of views.samples.values()) {
            this.sentRevisions.set(view.id, view.audioRevision);
        }
        for (const sample of document.samples) {
            this.register(sample);
        }
        client.patchBank(sessionId, {
            views: {
                presets: {
                    changed: Array.from(views.presets.values()),
                    removed: [],
                    order: views.presetOrder
                },
                instruments: {
                    changed: Array.from(views.instruments.values()),
                    removed: [],
                    order: views.instrumentOrder
                },
                samples: {
                    changed: [],
                    removed: [],
                    order: views.sampleOrder
                },
                defaultModulators: undefined,
                customCurves: { changed: [], order: undefined }
            },
            info: this.snapshot.info,
            sampleData: new Map(),
            sampleCopies: new Map(),
            sampleRestores: new Map()
        });
    }

    private register(sample: BasicSample) {
        const id = getObjectId(sample);
        if (this.registered.has(id)) {
            return;
        }
        this.registered.add(id);
        this.registry.register(sample, id);
    }

    /**
     * Makes the mirror copy a new sample's data from a sample of a session's mirror, when the
     * commit that adds it arrives.
     */
    public copyDataOnAdd(sample: BasicSample, source: SampleCopyRef) {
        this.pendingCopies.set(sample, source);
    }

    /**
     * Sends what changed since the last snapshot.
     */
    public update() {
        const previous = this.snapshot;
        const snapshot = this.store.getSnapshot();
        this.snapshot = snapshot;
        const isInfoChanged = previous.info !== snapshot.info;
        if (!isInfoChanged && previous.views === snapshot.views) {
            return;
        }
        const views = diffBankViews(previous.views, snapshot.views);
        const sampleData = new Map<number, SampleData>();
        const sampleCopies = new Map<number, SampleCopyRef>();
        const sampleRestores = new Map<number, number>();
        // One lookup for the commit, as a conversion changes every sample
        let samplesById: Map<number, BasicSample> | undefined;
        const findSample = (id: number) => {
            samplesById ??= new Map(
                this.document.samples.map((s) => [getObjectId(s), s])
            );
            const sample = samplesById.get(id);
            if (!sample) {
                throw new Error(`The sample with the id ${id} is gone.`);
            }
            return sample;
        };
        for (const view of views.samples.changed) {
            if (!this.registered.has(view.id)) {
                this.register(findSample(view.id));
            }
            if (this.sentRevisions.get(view.id) === view.audioRevision) {
                continue;
            }
            const sample = findSample(view.id);
            this.sentRevisions.set(view.id, view.audioRevision);
            const restored = this.store.getRestoredAudio(sample);
            const copy = this.pendingCopies.get(sample);
            if (restored) {
                sampleRestores.set(view.id, restored.snapshot);
            } else if (copy) {
                this.pendingCopies.delete(sample);
                sampleCopies.set(view.id, copy);
            } else {
                // A new empty sample has nothing to send, and the mirror's copy is empty too
                const data = getSampleData(sample);
                if (data) {
                    sampleData.set(view.id, copySampleData(data));
                }
            }
            // The editor's samples hold data only on its way to the mirror. The length stays,
            // and the store keeps the format, for the views.
            sample.releaseData();
        }
        this.client.patchBank(this.sessionId, {
            views,
            info: isInfoChanged ? snapshot.info : undefined,
            sampleData,
            sampleCopies,
            sampleRestores
        });
    }
}
