import { ExternalLink } from 'lucide-react';
import { useState } from 'react';
import type { SettingsRequest, SettingsResponse, TriggerView } from '../../../../src/api/contract.ts';
import type { AgentChoice } from '../../../../src/domain/tenancy.ts';
import { useSettings, useTeamMutation } from '../../api/queries.ts';
import { effortOptions, modelOptions } from '../../lib/agent-options.ts';
import { formatAge, formatFields } from '../../lib/format.ts';
import { useNow } from '../../lib/use-now.ts';
import { LaneDot } from '../item-badges.tsx';
import { ProviderLogins } from './provider-logins.tsx';
import { Badge } from '../ui/badge.tsx';
import { Button } from '../ui/button.tsx';
import { Dialog } from '../ui/dialog.tsx';
import { ErrorText, Label, SectionTitle, TextInput } from '../ui/field.tsx';
import { Select } from '../ui/select.tsx';

const OTHER_MODEL = '__other__';
const PARALLEL_CHOICES = ['1', '2', '3', '4', '5', '6', '7', '8'];

function settingsChange(settings: SettingsResponse, agent: AgentChoice, parallelItems: number): SettingsRequest {
  return parallelItems === settings.parallelItems ? { agent } : { agent, parallelItems };
}

function fallbackNotes({ agent, fallback }: SettingsResponse): string[] {
  return [
    ...(fallback.model === null
      ? []
      : [`The saved model ${agent.model} is not one this agent offers. A run uses ${fallback.model} when the provider has no such model.`]),
    ...(fallback.effort === null
      ? []
      : [`The saved effort ${agent.effort} is not one this agent offers. A run uses ${fallback.effort || 'the default of the model'}.`]),
  ];
}

function AgentForm({ settings, onDone }: { settings: SettingsResponse; onDone: () => void }) {
  const save = useTeamMutation('changeSettings');
  const [choice, setChoice] = useState<AgentChoice>({ ...settings.agent, effort: settings.fallback.effort ?? settings.agent.effort });
  const [parallelItems, setParallelItems] = useState(String(settings.parallelItems));
  const profile = settings.profiles.find((candidate) => candidate.name === choice.profile);
  const models = profile?.models ?? [];
  const [otherModel, setOtherModel] = useState(!models.includes(settings.agent.model) && settings.agent.model !== '');

  const selectProfile = (name: string) => {
    const next = settings.profiles.find((candidate) => candidate.name === name);
    setChoice({
      profile: name,
      model: '',
      effort: next?.efforts.includes(choice.effort) ? choice.effort : '',
    });
    setOtherModel(false);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label>Agent</Label>
          <Select
            value={choice.profile}
            onChange={selectProfile}
            ariaLabel="Agent"
            className="w-full"
            options={settings.profiles.map((candidate) => ({
              value: candidate.name,
              label: candidate.available ? candidate.name : `${candidate.name} (not set up)`,
              disabled: !candidate.available,
            }))}
          />
        </div>
        <div>
          <Label>Model</Label>
          <Select
            value={otherModel ? OTHER_MODEL : choice.model}
            onChange={(value) => {
              setOtherModel(value === OTHER_MODEL);
              if (value !== OTHER_MODEL) setChoice({ ...choice, model: value });
            }}
            ariaLabel="Model"
            className="w-full"
            options={[...modelOptions(models), { value: OTHER_MODEL, label: 'Another model' }]}
          />
        </div>
        {otherModel ? (
          <div className="col-span-2">
            <Label>Model name</Label>
            <TextInput
              value={choice.model}
              onChange={(event) => setChoice({ ...choice, model: event.target.value })}
              placeholder="For example claude-opus-5-5"
            />
          </div>
        ) : null}
        {profile && profile.efforts.length > 0 ? (
          <div>
            <Label>Effort</Label>
            <Select
              value={choice.effort}
              onChange={(effort) => setChoice({ ...choice, effort })}
              ariaLabel="Effort"
              className="w-full"
              options={effortOptions(profile.efforts)}
            />
          </div>
        ) : null}
        <div>
          <Label>Items at a time</Label>
          <Select
            value={parallelItems}
            onChange={setParallelItems}
            ariaLabel="Items at a time"
            className="w-full"
            options={PARALLEL_CHOICES.map((value) => ({ value, label: value }))}
          />
        </div>
      </div>
      {fallbackNotes(settings).map((note) => (
        <p key={note} className="text-xs text-warning">
          {note}
        </p>
      ))}
      <ProviderLogins settings={settings} />
      <p className="text-xs text-muted-foreground">The choice takes effect at the next step, without a restart.</p>
      <div className="flex justify-end gap-2">
        <Button onClick={onDone}>Cancel</Button>
        <Button
          variant="primary"
          disabled={save.isPending}
          onClick={() => save.mutate({ body: settingsChange(settings, choice, Number(parallelItems)) }, { onSuccess: onDone })}
        >
          Save
        </Button>
      </div>
      <ErrorText error={save.error} />
    </div>
  );
}

const TRIGGER_KIND_LABELS: Record<TriggerView['kind'], string> = {
  schedule: 'schedule',
  webhook: 'webhook',
  'pull-request': 'pull requests',
};

function lastActivityOf(trigger: TriggerView): string | null {
  return trigger.lastEventAt ?? trigger.lastFiredAt ?? trigger.lastPolledAt;
}

function TriggersList({ settings }: { settings: SettingsResponse }) {
  const now = useNow(30_000);
  if (settings.triggers.length === 0) {
    return <div className="text-xs text-muted-foreground">No trigger. A team adds them in triggers.yaml of its folder.</div>;
  }
  return (
    <div className="flex flex-col rounded-lg border border-border">
      {settings.triggers.map((trigger) => {
        const last = lastActivityOf(trigger);
        return (
          <div key={trigger.id} className="flex items-center gap-3 px-3 py-2 text-xs not-last:border-b not-last:border-border">
            <div className="min-w-0 flex-1">
              <div className="font-medium">{trigger.name}</div>
              <div className="truncate text-muted-foreground">{formatFields(trigger.config)}</div>
              {trigger.problem ? <div className="truncate text-danger">{trigger.problem}</div> : null}
              {trigger.reachable ? null : <div className="text-muted-foreground">Its secret is not set, so its webhook answers 404.</div>}
            </div>
            <Badge tone="outline">{TRIGGER_KIND_LABELS[trigger.kind]}</Badge>
            {trigger.workflow ? <Badge tone="outline">{trigger.workflow}</Badge> : null}
            {trigger.enabled ? null : <Badge>off</Badge>}
            <span className="w-16 text-right text-faint-foreground">{last ? formatAge(last, now) : 'never'}</span>
          </div>
        );
      })}
    </div>
  );
}

function SourcesList({ settings }: { settings: SettingsResponse }) {
  const now = useNow(30_000);
  return (
    <div className="flex flex-col gap-2">
      {settings.sources.map((source) => (
        <div key={source.id} className="rounded-lg border border-border">
          <div className="flex items-center gap-2 border-b border-border px-3 py-2">
            <span className="font-medium">{source.name}</span>
            <Badge tone="outline">{source.kind}</Badge>
          </div>
          {source.watches.length === 0 ? (
            <div className="px-3 py-2 text-xs text-muted-foreground">No watch. Items come from the page and the agent.</div>
          ) : (
            source.watches.map((watch) => (
              <div key={watch.id} className="flex items-center gap-3 px-3 py-2 text-xs not-last:border-b not-last:border-border">
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{watch.name}</div>
                  <div className="truncate text-muted-foreground">{formatFields(watch.filter)}</div>
                </div>
                <Badge tone="outline">{watch.workflow}</Badge>
                {watch.autoAccept ? <Badge tone="accent">auto-accept</Badge> : null}
                {watch.enabled ? null : <Badge>off</Badge>}
                <span className="w-16 text-right text-faint-foreground">{watch.lastPolledAt ? formatAge(watch.lastPolledAt, now) : 'never'}</span>
              </div>
            ))
          )}
        </div>
      ))}
    </div>
  );
}

function WorkflowsList({ settings }: { settings: SettingsResponse }) {
  return (
    <div className="flex flex-col gap-2">
      {settings.workflows.map((workflow) => (
        <div key={workflow.name} className="rounded-lg border border-border px-3 py-2">
          <div className="flex items-center gap-2">
            <span className="font-medium">{workflow.title}</span>
            <span className="font-mono text-[11px] text-faint-foreground">{workflow.name}</span>
          </div>
          <div className="text-xs text-muted-foreground">{workflow.description}</div>
          <div className="mt-2 flex flex-wrap items-center gap-1">
            {workflow.phases.map((phase) => (
              <span key={phase.id} className="inline-flex items-center gap-1 rounded border border-border px-1.5 py-0.5 text-[11px]">
                <LaneDot lane={phase.lane} className="size-1.5" />
                {phase.title}
              </span>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function SettingsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const settings = useSettings();
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Settings"
      description="The coding agent of this team, and what feeds its inbox."
      className="w-[640px]"
    >
      {settings.data ? (
        <div className="flex flex-col gap-6">
          <section>
            <SectionTitle>Agent</SectionTitle>
            <AgentForm
              key={`${settings.data.agent.profile}/${settings.data.agent.model}/${settings.data.agent.effort}/${settings.data.parallelItems}`}
              settings={settings.data}
              onDone={() => onOpenChange(false)}
            />
          </section>
          <section>
            <SectionTitle>Sources and watches</SectionTitle>
            <SourcesList settings={settings.data} />
          </section>
          <section>
            <SectionTitle>Triggers</SectionTitle>
            <TriggersList settings={settings.data} />
          </section>
          <section>
            <SectionTitle>Workflows</SectionTitle>
            <WorkflowsList settings={settings.data} />
          </section>
          {settings.data.links.length > 0 ? (
            <section>
              <SectionTitle>Links</SectionTitle>
              <div className="flex flex-wrap gap-3">
                {settings.data.links.map((link) => (
                  <a
                    key={link.url}
                    href={link.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-accent hover:underline"
                  >
                    {link.label}
                    <ExternalLink className="size-3" />
                  </a>
                ))}
              </div>
            </section>
          ) : null}
        </div>
      ) : (
        <p className="text-muted-foreground">Loading the settings</p>
      )}
    </Dialog>
  );
}
