import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { parse } from 'yaml';
import { z } from 'zod';
import { errorMessage } from '../../shared/errors.ts';

const SKILL_FILE = 'SKILL.md';
const REPOSITORIES_DIR = 'repos';
const REPOSITORY_SKILL_DIRS = [join('.claude', 'skills'), join('.agents', 'skills')];
const FRONT_MATTER = /^---\r?\n([\s\S]*?)\r?\n---/;
const frontMatterSchema = z.object({ name: z.string().min(1).optional(), description: z.string().min(1) });

export interface Skill {
  name: string;
  description: string;
  file: string;
}

export function discoveredSkills(teamFolders: string[], cwd: string, note: (text: string) => void): Skill[] {
  teamFolders
    .filter((folder) => !existsSync(folder))
    .forEach((folder) => note(`Devyard: the skills folder ${folder} does not exist here, so the agent does not see its skills`));
  const repositories = [cwd, ...subfolders(join(cwd, REPOSITORIES_DIR))];
  const repositoryFolders = repositories.flatMap((repository) => REPOSITORY_SKILL_DIRS.map((dir) => join(repository, dir)));
  return [...teamFolders, ...repositoryFolders].flatMap((folder) => skillsIn(folder, note));
}

export function skillsPrompt(skills: Skill[]): string | undefined {
  if (skills.length === 0) {
    return undefined;
  }
  return [
    'Skills hold the instructions for particular kinds of tasks. When your task matches the description of a skill, read its SKILL.md with the read tool before you start, and follow it. A file that a skill names is relative to the folder of its SKILL.md.',
    '',
    ...skills.map((skill) => `- ${skill.name}: ${skill.description} (${skill.file})`),
  ].join('\n');
}

function skillsIn(folder: string, note: (text: string) => void): Skill[] {
  if (existsSync(join(folder, SKILL_FILE))) {
    return skillOf(join(folder, SKILL_FILE), note);
  }
  return subfolders(folder)
    .map((skillFolder) => join(skillFolder, SKILL_FILE))
    .filter((file) => existsSync(file))
    .flatMap((file) => skillOf(file, note));
}

function skillOf(file: string, note: (text: string) => void): Skill[] {
  try {
    const frontMatter = FRONT_MATTER.exec(readFileSync(file, 'utf8'))?.[1];
    const parsed = frontMatterSchema.safeParse(frontMatter === undefined ? {} : parse(frontMatter));
    if (!parsed.success) {
      note(`Devyard: the skill ${file} has no description in its front matter, so the agent does not see it`);
      return [];
    }
    return [{ name: parsed.data.name ?? basename(dirname(file)), description: parsed.data.description.replace(/\s+/g, ' ').trim(), file }];
  } catch (error) {
    note(`Devyard: the skill ${file} cannot be read, so the agent does not see it: ${errorMessage(error)}`);
    return [];
  }
}

function subfolders(folder: string): string[] {
  if (!existsSync(folder)) {
    return [];
  }
  return readdirSync(folder)
    .map((name) => join(folder, name))
    .filter((path) => statSync(path, { throwIfNoEntry: false })?.isDirectory() === true)
    .sort();
}
