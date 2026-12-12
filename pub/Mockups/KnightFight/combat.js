// One opponent owns one duel. All timers use simulation time, including hit-stop.
window.KFCombat = (() => {
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const maxHealth = round => Math.min(5, 1 + Math.floor(round / 2));

  class Brain {
    constructor(k, round) {
      this.k = k;
      this.maxHP = this.hp = maxHealth(round);
      this.level = 1 - Math.exp(-(round - 1) / 5);
      this.state = 'enter';
      this.t = this.next = this.cool = this.lockUntil = 0;
      this.reaction = this.home = this.followUp = null;
    }

    get ready() { return this.state !== 'dead' && this.t >= this.lockUntil; }

    update(dt) {
      const k = this.k, L = this.level;
      this.t += dt;
      if (this.state === 'enter') {
        if (k.busy) return;
        if (k.pos.distanceTo(k.goal) < .08) {
          this.state = 'fight';
          k.setBase('stance', .35);
          k.turnRate = 7;
          if (this.hp < this.maxHP) {
            // An ambush puts the knight on alert. Keep the original entry goal.
            this.react();
          } else {
            const r = Math.random();
            if (!L || r < .25) k.play('salute');
            else if (r < .45) k.play('taunt');
          }
          this.next = this.t + rand(.65, 1.15);
        } else if (this.hp < this.maxHP) {
          // Advance under cover after the first ambush instead of walking into repeated hits.
          k.play('guard', .3, .09);
        }
        return;
      }
      if (this.state !== 'fight') return;
      if (this.reaction && this.t >= this.reaction.at) {
        const { high, vertical } = this.reaction;
        this.reaction = null;
        this.react(high, vertical);
      }
      if (k.busy || this.reaction) return;
      if (this.home) {
        k.moveTo(this.home.x, this.home.z, 1.2);
        this.home = null;
      }
      if (this.followUp) {
        const action = this.followUp;
        this.followUp = null;
        if (action === 'riposte') this.attack(.77 - .19 * L, true);
        else if (action === 'step') this.dodge();
        else k.play('guard', .34, .1);
        this.next = this.t + 1.1;
        return;
      }
      if (this.t < this.next) return;
      const r = Math.random(), attackChance = .22 + .3 * L;
      if (r < attackChance) this.attack();
      else if (r < attackChance + .34) this.reposition();
      else if (r < attackChance + .49) k.play('guard', rand(.45, .85));
      else if (r < attackChance + .57) k.play('taunt');
      else k.moveTo(clamp(k.goal.x + rand(-.2, .2), -1.7, 1.7), clamp(k.goal.z + rand(-.15, .15), .1, .6), .8);
      this.next = this.t + (1.5 - .6 * L) * rand(.6, 1.4);
    }

    reposition() {
      const k = this.k;
      const dir = k.goal.x > 1 ? -1 : k.goal.x < -1 ? 1 : Math.random() < .5 ? -1 : 1;
      k.moveTo(clamp(k.goal.x + dir * rand(.5, 1.2), -1.7, 1.7), rand(.12, .55), 1 + .6 * this.level);
    }

    dodge() {
      const k = this.k;
      const dir = k.pos.x > .8 ? -1 : k.pos.x < -.8 ? 1 : Math.random() < .5 ? -1 : 1;
      k.play('dodge', .26);
      k.moveTo(clamp(k.pos.x + dir * .7, -1.8, 1.8), k.goal.z, 2.6);
    }

    attack(w = rand(.98, 1.16) - .42 * this.level, riposte = false) {
      const k = this.k;
      this.home = k.goal.clone();
      k.play('attack', w);
      k.clip.riposte = riposte;
      if (this.level && (riposte || Math.random() < .5 * this.level)) k.cover();
    }

    onThreat(high, vertical) {
      const k = this.k, L = this.level;
      if (this.state !== 'fight' || this.reaction || this.t < this.cool || !this.ready) return;
      if (k.flag('guard') || k.flag('parry') || this.followUp) return;
      if (k.busy && k.clipName === 'attack' && (!k.flag('coverable') || k.clip.coverAt != null)) return;
      this.cool = this.t + .85 - .32 * L;
      if (Math.random() < .25 + .65 * L) {
        this.reaction = { at: this.t + (.16 - .115 * L) * rand(.8, 1.1), high, vertical };
      }
    }

    react(high = false, vertical = false) {
      const k = this.k;
      if (k.busy && k.clipName === 'attack') {
        // Only the shield arm changes. The attack events keep their original timing.
        if (this.level && k.flag('coverable')) k.cover();
        return;
      }
      if (k.flag('guard') || k.flag('parry') || !this.ready) return;
      const r = Math.random();
      if (r < (vertical ? .5 : .16)) this.dodge();
      else if (high) k.play('parryHigh', .36);
      else if (r < .57) k.play('parry', .35, .055);
      else k.play('guard', rand(.34, .6), .1);
    }

    onDefended(kind) {
      const k = this.k;
      this.reaction = null;
      this.lockUntil = this.t + .11;
      // A shield contact cannot cancel a committed swing. Exposed parts still take damage.
      if (kind === 'block' && k.flag('committed')) return;
      this.home = null;
      k.glint = 0;
      k.play(kind === 'block' ? 'blockHit' : 'parryHit');
      if (this.state !== 'fight') return;
      k.moveTo(clamp(k.pos.x - Math.sin(k.yaw) * .18, -1.8, 1.8), clamp(k.pos.z - .16, -.2, .7), 1.6);
      this.followUp = kind === 'parry' || Math.random() < .2 + .6 * this.level ? 'riposte' : null;
      this.next = this.t + 1;
    }

    takeHit(dirX) {
      const k = this.k;
      this.reaction = this.home = this.followUp = null;
      k.glint = 0;
      if (--this.hp === 0) {
        this.state = 'dead';
        return;
      }
      const duration = .46 - .13 * this.level;
      this.lockUntil = this.t + duration * .75;
      this.cool = this.t + duration;
      k.play('recoil', duration);
      if (this.state === 'enter') return;
      k.moveTo(clamp(k.pos.x + dirX * .16, -1.7, 1.7), clamp(k.pos.z - .17, -.2, .55), 1.5);
      const r = Math.random();
      this.followUp = r < .12 + .45 * this.level ? 'riposte' : r < .75 ? 'step' : 'guard';
    }
  }
  return { Brain, maxHealth };
})();
