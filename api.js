import express from 'express';
import fs from 'fs';
import path from 'path';
import cron from 'node-cron';
import { coletarDados } from './collect.js';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'dados_abastecimentos');

// ==================== SCHEDULER ====================

// Executar coleta a cada 30 minutos
const tarefaColeta = cron.schedule('*/30 * * * *', async () => {
  console.log(`\n⏱️  [${new Date().toLocaleString()}] Iniciando coleta agendada...`);
  try {
    const resultado = await coletarDados(true, 10);
    console.log(`✓ Coleta concluída: ${resultado.processados} novos recibos, ${resultado.duplicatas} duplicatas\n`);
  } catch (erro) {
    console.error(`✗ Erro na coleta agendada: ${erro.message}\n`);
  }
});

// Executar coleta imediatamente ao iniciar a API
console.log(`\n🚀 Iniciando coleta ao startup...`);
coletarDados(true, 10).catch(erro => {
  console.error(`Erro na coleta inicial: ${erro.message}`);
});

app.use(express.json());

// ==================== UTILITÁRIOS ====================

// Função para ler todos os dados de um mês
function lerDadosMes(mesAno) {
  try {
    const nomeArquivo = path.join(DATA_DIR, `abastecimentos_${mesAno}.json`);
    if (!fs.existsSync(nomeArquivo)) {
      return [];
    }
    return JSON.parse(fs.readFileSync(nomeArquivo, 'utf-8'));
  } catch {
    return [];
  }
}

// Função para listar todos os arquivos de mês disponíveis
function listarMesesDisponiveis() {
  try {
    const arquivos = fs.readdirSync(DATA_DIR);
    return arquivos
      .filter(f => f.startsWith('abastecimentos_') && f.endsWith('.json'))
      .map(f => f.replace('abastecimentos_', '').replace('.json', ''))
      .sort()
      .reverse();
  } catch {
    return [];
  }
}

// Função para comparar datas (DD/MM/YYYY HH:MM:SS)
function parseDataFiscal(dataStr) {
  try {
    const [data, hora] = dataStr.split(' ');
    const [dia, mes, ano] = data.split('/');
    const [h, m, s] = hora.split(':');
    return new Date(ano, mes - 1, dia, h, m, s);
  } catch {
    return null;
  }
}

// ==================== ENDPOINTS ====================

// GET / - Status da API
app.get('/', (req, res) => {
  const meses = listarMesesDisponiveis();
  res.json({
    mensagem: 'API de Consulta de Abastecimentos',
    versao: '1.0.0',
    endpoints: {
      consultar: 'GET /api/abastecimentos?mes=YYYY-MM&placa=XXX&motorista=NOME&data_inicio=DD/MM/YYYY&data_fim=DD/MM/YYYY',
      atualizar: 'POST /api/update',
      listar_meses: 'GET /api/meses',
      status: 'GET /api/status'
    },
    meses_disponiveis: meses,
    total_arquivos: meses.length
  });
});

// GET /api/meses - Listar meses disponíveis
app.get('/api/meses', (req, res) => {
  const meses = listarMesesDisponiveis();
  const totaisoPorMes = {};

  meses.forEach(mes => {
    const dados = lerDadosMes(mes);
    totaisoPorMes[mes] = dados.length;
  });

  res.json({
    meses: meses,
    totais: totaisoPorMes
  });
});

// GET /api/abastecimentos - Consultar com filtros
app.get('/api/abastecimentos', (req, res) => {
  try {
    let { mes, placa, motorista, data_inicio, data_fim } = req.query;

    // Se não forneceu mês, usar o mês/ano atual
    if (!mes) {
      const agora = new Date();
      const ano = agora.getFullYear();
      const mesAtual = String(agora.getMonth() + 1).padStart(2, '0');
      mes = `${ano}-${mesAtual}`;
    }

    // Ler dados do mês
    let dados = lerDadosMes(mes);

    if (dados.length === 0) {
      return res.json({
        mes,
        total: 0,
        dados: [],
        mensagem: 'Nenhum dado encontrado para este mês'
      });
    }

    // Filtrar por placa
    if (placa) {
      dados = dados.filter(d => 
        d.placa && d.placa.toUpperCase().includes(placa.toUpperCase())
      );
    }

    // Filtrar por motorista
    if (motorista) {
      dados = dados.filter(d => 
        d.motorista && d.motorista.toUpperCase().includes(motorista.toUpperCase())
      );
    }

    // Filtrar por intervalo de datas
    if (data_inicio || data_fim) {
      const dataInicio = data_inicio ? parseDataFiscal(`${data_inicio} 00:00:00`) : null;
      const dataFim = data_fim ? parseDataFiscal(`${data_fim} 23:59:59`) : null;

      dados = dados.filter(d => {
        const dataDado = parseDataFiscal(d.data_hora_fiscal);
        if (!dataDado) return false;
        
        if (dataInicio && dataDado < dataInicio) return false;
        if (dataFim && dataDado > dataFim) return false;
        
        return true;
      });
    }

    // Calcular resumo
    const total_litros = dados.reduce((sum, d) => {
      const qtd = parseFloat((d.quantidade || '0').replace(',', '.'));
      return sum + (isNaN(qtd) ? 0 : qtd);
    }, 0);

    const total_valor = dados.reduce((sum, d) => {
      const val = parseFloat((d.total_geral || '0').replace(',', '.'));
      return sum + (isNaN(val) ? 0 : val);
    }, 0);

    res.json({
      mes,
      filtros_aplicados: {
        placa: placa || null,
        motorista: motorista || null,
        data_inicio: data_inicio || null,
        data_fim: data_fim || null
      },
      resumo: {
        total_abastecimentos: dados.length,
        total_litros: parseFloat(total_litros.toFixed(2)),
        total_valor: parseFloat(total_valor.toFixed(2))
      },
      dados
    });

  } catch (erro) {
    res.status(500).json({ erro: erro.message });
  }
});

// GET /api/status - Status do sistema
app.get('/api/status', (req, res) => {
  try {
    const meses = listarMesesDisponiveis();
    let totalAbastecimentos = 0;

    meses.forEach(mes => {
      const dados = lerDadosMes(mes);
      totalAbastecimentos += dados.length;
    });

    res.json({
      status: 'online',
      meses_disponiveis: meses,
      total_abastecimentos: totalAbastecimentos,
      diretorio_dados: path.resolve(DATA_DIR)
    });

  } catch (erro) {
    res.status(500).json({ erro: erro.message });
  }
});

// POST /api/update - Atualizar dados de novos emails (Manual)
app.post('/api/update', async (req, res) => {
  try {
    const { forceUpdate } = req.query;
    const force = forceUpdate === 'true';
    console.log(`[${new Date().toLocaleString()}] Coleta manual acionada via API${force ? ' (ForceUpdate)' : ''}`);
    const resultado = await coletarDados(false, 10, force);

    res.json({
      sucesso: resultado.sucesso,
      timestamp: new Date().toISOString(),
      mensagem: `${resultado.processados} novos recibos adicionados`,
      detalhes: {
        novos_recibos: resultado.processados,
        duplicatas_encontradas: resultado.duplicatas,
        emails_filtrados: resultado.filtrados
      }
    });

  } catch (erro) {
    res.status(500).json({
      sucesso: false,
      timestamp: new Date().toISOString(),
      erro: erro.message
    });
  }
});

// ==================== INICIAR SERVIDOR ====================

app.listen(PORT, () => {
  console.log(`\n🚀 API de Abastecimentos iniciada em http://localhost:${PORT}`);
  console.log(`\nExemplos de uso:`);
  console.log(`  GET  http://localhost:${PORT}/api/meses`);
  console.log(`  GET  http://localhost:${PORT}/api/abastecimentos?mes=2026-01`);
  console.log(`  GET  http://localhost:${PORT}/api/abastecimentos?mes=2026-01&placa=GCZ`);
  console.log(`  GET  http://localhost:${PORT}/api/abastecimentos?mes=2026-01&motorista=JOEL`);
  console.log(`  GET  http://localhost:${PORT}/api/abastecimentos?mes=2026-01&data_inicio=20/01/2026&data_fim=22/01/2026`);
  console.log(`  POST http://localhost:${PORT}/api/update`);
  console.log(`  POST http://localhost:${PORT}/api/update?forceUpdate=true (busca 1000 emails)`);
  console.log(`\n`);
});
