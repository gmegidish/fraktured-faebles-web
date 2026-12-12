// Minimal NMOS 6502 interpreter (documented opcodes, no cycle counting, no decimal mode).
// Used only to run the original game binary as a reference in tests.
const N = 0x80;
const V = 0x40;
const Z = 0x02;
const C = 0x01;

const OPS = {};
function define(mode, table) {
	for (const pair of table.split(' ')) {
		const [name, code] = pair.split(':');
		OPS[parseInt(code, 16)] = [name, mode];
	}
}
define('imp', 'BRK:00 PHP:08 ASLA:0a CLC:18 PLP:28 ROLA:2a SEC:38 RTI:40 PHA:48 LSRA:4a CLI:58 RTS:60 PLA:68 RORA:6a SEI:78 DEY:88 TXA:8a TYA:98 TXS:9a TAY:a8 TAX:aa CLV:b8 TSX:ba INY:c8 DEX:ca CLD:d8 INX:e8 NOP:ea SED:f8');
define('imm', 'ORA:09 AND:29 EOR:49 ADC:69 LDY:a0 LDX:a2 LDA:a9 CPY:c0 CMP:c9 CPX:e0 SBC:e9');
define('zp', 'ORA:05 ASL:06 BIT:24 AND:25 ROL:26 EOR:45 LSR:46 ADC:65 ROR:66 STY:84 STA:85 STX:86 LDY:a4 LDA:a5 LDX:a6 CPY:c4 CMP:c5 DEC:c6 CPX:e4 SBC:e5 INC:e6');
define('zpx', 'ORA:15 ASL:16 AND:35 ROL:36 EOR:55 LSR:56 ADC:75 ROR:76 STY:94 STA:95 LDY:b4 LDA:b5 CMP:d5 DEC:d6 SBC:f5 INC:f6');
define('zpy', 'STX:96 LDX:b6');
define('inx', 'ORA:01 AND:21 EOR:41 ADC:61 STA:81 LDA:a1 CMP:c1 SBC:e1');
define('iny', 'ORA:11 AND:31 EOR:51 ADC:71 STA:91 LDA:b1 CMP:d1 SBC:f1');
define('abs', 'ORA:0d ASL:0e JSR:20 BIT:2c AND:2d ROL:2e JMP:4c EOR:4d LSR:4e ADC:6d ROR:6e STY:8c STA:8d STX:8e LDY:ac LDA:ad LDX:ae CPY:cc CMP:cd DEC:ce CPX:ec SBC:ed INC:ee');
define('abx', 'ORA:1d ASL:1e AND:3d ROL:3e EOR:5d LSR:5e ADC:7d ROR:7e STA:9d LDY:bc LDA:bd CMP:dd DEC:de SBC:fd INC:fe');
define('aby', 'ORA:19 AND:39 EOR:59 ADC:79 STA:99 LDA:b9 LDX:be CMP:d9 SBC:f9');
define('ind', 'JMP:6c');
define('rel', 'BPL:10 BMI:30 BVC:50 BVS:70 BCC:90 BCS:b0 BNE:d0 BEQ:f0');

export class Cpu {
	constructor(memory) {
		this.m = memory;
		this.a = 0;
		this.x = 0;
		this.y = 0;
		this.s = 0xff;
		this.p = 0x20;
		this.pc = 0;
	}

	flag(bit, on) {
		this.p = on ? this.p | bit : this.p & ~bit;
	}

	nz(value) {
		this.flag(Z, value === 0);
		this.flag(N, value & 0x80);
		return value;
	}

	push(value) {
		this.m[0x100 + this.s] = value;
		this.s = (this.s - 1) & 0xff;
	}

	pull() {
		this.s = (this.s + 1) & 0xff;
		return this.m[0x100 + this.s];
	}

	word(address) {
		return this.m[address] | (this.m[(address + 1) & 0xffff] << 8);
	}

	rts() {
		const low = this.pull();
		this.pc = ((low | (this.pull() << 8)) + 1) & 0xffff;
	}

	adc(value) {
		const sum = this.a + value + (this.p & C);
		this.flag(V, ~(this.a ^ value) & (this.a ^ sum) & 0x80);
		this.flag(C, sum > 0xff);
		this.a = this.nz(sum & 0xff);
	}

	compare(register, value) {
		this.flag(C, register >= value);
		this.nz((register - value) & 0xff);
	}

	shift(name, value) {
		const carry = this.p & C;
		let result;
		if (name === 'ASL' || name === 'ROL') {
			this.flag(C, value & 0x80);
			result = ((value << 1) & 0xff) | (name === 'ROL' ? carry : 0);
		} else {
			this.flag(C, value & 1);
			result = (value >> 1) | (name === 'ROR' ? carry << 7 : 0);
		}
		return this.nz(result);
	}

	address(mode) {
		const { m } = this;
		const at = this.pc;
		switch (mode) {
			case 'imm': this.pc += 1; return at;
			case 'zp': this.pc += 1; return m[at];
			case 'zpx': this.pc += 1; return (m[at] + this.x) & 0xff;
			case 'zpy': this.pc += 1; return (m[at] + this.y) & 0xff;
			case 'inx': {
				this.pc += 1;
				const z = (m[at] + this.x) & 0xff;
				return m[z] | (m[(z + 1) & 0xff] << 8);
			}
			case 'iny': {
				this.pc += 1;
				const z = m[at];
				return ((m[z] | (m[(z + 1) & 0xff] << 8)) + this.y) & 0xffff;
			}
			case 'abs': this.pc += 2; return this.word(at);
			case 'abx': this.pc += 2; return (this.word(at) + this.x) & 0xffff;
			case 'aby': this.pc += 2; return (this.word(at) + this.y) & 0xffff;
			case 'ind': {
				const pointer = this.word(at);
				return m[pointer] | (m[(pointer & 0xff00) | ((pointer + 1) & 0xff)] << 8);
			}
			case 'rel': this.pc += 1; return (this.pc + ((m[at] << 24) >> 24)) & 0xffff;
			default: return 0;
		}
	}

	step() {
		const start = this.pc;
		const op = OPS[this.m[start]];
		if (!op || op[0] === 'BRK') {
			throw new Error(`bad opcode ${this.m[start].toString(16)} at ${start.toString(16)}`);
		}
		const [name, mode] = op;
		this.pc += 1;
		const ea = this.address(mode);
		const { m } = this;
		switch (name) {
			case 'LDA': this.a = this.nz(m[ea]); break;
			case 'LDX': this.x = this.nz(m[ea]); break;
			case 'LDY': this.y = this.nz(m[ea]); break;
			case 'STA': m[ea] = this.a; break;
			case 'STX': m[ea] = this.x; break;
			case 'STY': m[ea] = this.y; break;
			case 'AND': this.a = this.nz(this.a & m[ea]); break;
			case 'ORA': this.a = this.nz(this.a | m[ea]); break;
			case 'EOR': this.a = this.nz(this.a ^ m[ea]); break;
			case 'ADC': this.adc(m[ea]); break;
			case 'SBC': this.adc(m[ea] ^ 0xff); break;
			case 'CMP': this.compare(this.a, m[ea]); break;
			case 'CPX': this.compare(this.x, m[ea]); break;
			case 'CPY': this.compare(this.y, m[ea]); break;
			case 'INC': m[ea] = this.nz((m[ea] + 1) & 0xff); break;
			case 'DEC': m[ea] = this.nz((m[ea] - 1) & 0xff); break;
			case 'INX': this.x = this.nz((this.x + 1) & 0xff); break;
			case 'INY': this.y = this.nz((this.y + 1) & 0xff); break;
			case 'DEX': this.x = this.nz((this.x - 1) & 0xff); break;
			case 'DEY': this.y = this.nz((this.y - 1) & 0xff); break;
			case 'TAX': this.x = this.nz(this.a); break;
			case 'TAY': this.y = this.nz(this.a); break;
			case 'TXA': this.a = this.nz(this.x); break;
			case 'TYA': this.a = this.nz(this.y); break;
			case 'TSX': this.x = this.nz(this.s); break;
			case 'TXS': this.s = this.x; break;
			case 'PHA': this.push(this.a); break;
			case 'PLA': this.a = this.nz(this.pull()); break;
			case 'PHP': this.push(this.p | 0x30); break;
			case 'PLP': this.p = this.pull(); break;
			case 'CLC': this.flag(C, false); break;
			case 'SEC': this.flag(C, true); break;
			case 'CLV': this.flag(V, false); break;
			case 'CLD': case 'SED': case 'CLI': case 'SEI': case 'NOP': break;
			case 'BIT':
				this.flag(Z, (this.a & m[ea]) === 0);
				this.flag(N, m[ea] & 0x80);
				this.flag(V, m[ea] & 0x40);
				break;
			case 'ASLA': case 'ROLA': case 'LSRA': case 'RORA':
				this.a = this.shift(name.slice(0, 3), this.a);
				break;
			case 'ASL': case 'ROL': case 'LSR': case 'ROR':
				m[ea] = this.shift(name, m[ea]);
				break;
			case 'JMP': this.pc = ea; break;
			case 'JSR':
				this.push((this.pc - 1) >> 8);
				this.push((this.pc - 1) & 0xff);
				this.pc = ea;
				break;
			case 'RTS': this.rts(); break;
			case 'BPL': this.branch(ea, !(this.p & N)); break;
			case 'BMI': this.branch(ea, this.p & N); break;
			case 'BVC': this.branch(ea, !(this.p & V)); break;
			case 'BVS': this.branch(ea, this.p & V); break;
			case 'BCC': this.branch(ea, !(this.p & C)); break;
			case 'BCS': this.branch(ea, this.p & C); break;
			case 'BNE': this.branch(ea, !(this.p & Z)); break;
			case 'BEQ': this.branch(ea, this.p & Z); break;
			default: throw new Error(`unimplemented ${name}`);
		}
	}

	branch(target, taken) {
		if (taken) {
			this.pc = target;
		}
	}
}
