import { Resend } from 'resend';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const resend = new Resend(process.env.RESEND_API_KEY || 're_7deBvTcQ_MeMU4droUAQvSvkWT2MHNETb');
const ORIGEM_EMAIL = process.env.ORIGEM_EMAIL || 'faturamentoampapetro@tixpart.com.br';
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'dados_abastecimentos');

// Criar diretório se não existir
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// Função para extrair dados do HTML do recibo
function parseRecibo(html) {
  try {
    const limpar = (texto) => texto.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();
    
    const extrairValor = (padrao) => {
      const match = html.match(padrao);
      return match ? limpar(match[1]) : null;
    };

    const dados = {
      numero_documento: extrairValor(/N°\s*do\s*Documento:\s*([^<]*)/i),
      data_hora_fiscal: extrairValor(/Data\/Hora\s*Fiscal:\s*([^<]*)/i),
      
      // Estabelecimento Emitente
      denominacao: extrairValor(/Denominação\s*:\s*([^<]*)/i),
      razao_social: extrairValor(/Razão\s*Social:\s*([^<]*)/i),
      cnpj: extrairValor(/CNPJ[.]*:\s*([^<]*)/i),
      
      // Destinatário
      nome_destinatario: extrairValor(/Nome[.]*:\s*([^<]*)/i),
      cpf_cnpj_destinatario: extrairValor(/CPF\/CNPJ:\s*([^<]*)/i),
      endereco: extrairValor(/Endereço:\s*([^<]*)/i),
      bairro: extrairValor(/Bairro[.]*:\s*([^<]*)/i),
      
      // Produto
      produto: extrairValor(/Produto:\s*([^<]*)/i),
      quantidade: extrairValor(/Quantidade:\s*([0-9.,]+)/),
      unitario: extrairValor(/Unitário:\s*R\$\s*([0-9.,]+)/i),
      desconto: extrairValor(/Desconto:\s*R\$\s*([0-9.,]+)/i),
      total_produto: extrairValor(/(?:Total:\s*R\$\s*([0-9.,]+))/),
      
      // Totais
      total: extrairValor(/Total[.]*:\s*R\$\s*([0-9.,]+)/),
      total_geral: extrairValor(/Total\s*Geral:\s*R\$\s*([0-9.,]+)/),
      
      // Adicionais
      funcionario: extrairValor(/Funcionário:\s*([^<]*)/i),
      motorista: extrairValor(/Motorista:\s*([^<]*)/i),
      placa: extrairValor(/Placa:\s*([^<]*)/i),
      km: extrairValor(/Km:\s*([0-9.,]+)/),
      km_l: extrairValor(/Km\/L:\s*([0-9.,]+)/),
    };

    return dados;
  } catch (erro) {
    console.error('Erro ao parsear recibo:', erro);
    return null;
  }
}

// Função para obter arquivo JSON do mês
function obterArquivoMes(dataFiscal) {
  try {
    const dataParte = dataFiscal.split(' ')[0];
    const [dia, mes, ano] = dataParte.split('/');
    const mesAno = `${ano}-${mes.padStart(2, '0')}`;
    return path.join(DATA_DIR, `abastecimentos_${mesAno}.json`);
  } catch {
    return path.join(DATA_DIR, 'abastecimentos_sem_data.json');
  }
}

// Função para verificar se email_id já existe no arquivo
function verificarDuplicata(nomeArquivo, emailId) {
  try {
    if (!fs.existsSync(nomeArquivo)) {
      return false;
    }
    const conteudo = JSON.parse(fs.readFileSync(nomeArquivo, 'utf-8'));
    return conteudo.some(item => item.email_id === emailId);
  } catch {
    return false;
  }
}

// Função para salvar dados no JSON do mês
function salvarDadosMes(nomeArquivo, dados) {
  let conteudo = [];
  
  if (fs.existsSync(nomeArquivo)) {
    const arquivo = fs.readFileSync(nomeArquivo, 'utf-8');
    conteudo = JSON.parse(arquivo);
  }
  
  conteudo.push(dados);
  fs.writeFileSync(nomeArquivo, JSON.stringify(conteudo, null, 2), 'utf-8');
}

export async function coletarDados(verbose = true, limite = 10, forceUpdate = false) {
  // Se forceUpdate for true, buscar 1000 emails
  const limiteReal = forceUpdate ? 1000 : limite;
  
  if (verbose) {
    console.log(`[${new Date().toLocaleString()}] Processando emails de origem: ${ORIGEM_EMAIL}`);
    if (forceUpdate) {
      console.log(`⚡ ForceUpdate ativado - buscando ${limiteReal} emails`);
    }
  }
  
  // 1. Listar os últimos N emails recebidos
  const { data: emailList, error: listError } = await resend.emails.receiving.list({ 
    limit: limiteReal 
  });

  if (listError) {
    console.error('Erro ao listar emails:', listError);
    return { sucesso: false, processados: 0, duplicatas: 0 };
  }

  let processados = 0;
  let duplicatas = 0;
  let filtrados = 0;

  // 2. Iterar e obter o conteúdo de cada email
  for (const email of emailList.data) {
    // Filtrar apenas emails da origem especificada
    if (email.from !== ORIGEM_EMAIL) {
      filtrados++;
      continue;
    }

    const { data: emailContent, error: getError } = await resend.emails.receiving.get(email.id);

    if (getError) {
      console.error(`Erro ao obter email ${email.id}:`, getError);
      continue;
    }

    // 3. Parsear o HTML do recibo
    if (emailContent.html) {
      const dadosRecibo = parseRecibo(emailContent.html);
      
      if (dadosRecibo && dadosRecibo.numero_documento) {
        // Adicionar informações do email
        dadosRecibo.email_id = emailContent.id;
        dadosRecibo.email_from = emailContent.from;
        dadosRecibo.email_to = emailContent.to;
        dadosRecibo.email_received_at = emailContent.created_at;
        dadosRecibo.email_subject = emailContent.subject;

        // Salvar em arquivo JSON do mês
        if (dadosRecibo.data_hora_fiscal) {
          const nomeArquivo = obterArquivoMes(dadosRecibo.data_hora_fiscal);
          
          // Verificar duplicata
          if (verificarDuplicata(nomeArquivo, dadosRecibo.email_id)) {
            if (verbose) {
              console.log(`⊘ Recibo #${dadosRecibo.numero_documento} já existe (duplicata)`);
            }
            duplicatas++;
          } else {
            salvarDadosMes(nomeArquivo, dadosRecibo);
            if (verbose) {
              console.log(`✓ Recibo #${dadosRecibo.numero_documento} salvo em ${path.basename(nomeArquivo)}`);
            }
            processados++;
          }
        } else {
          console.warn(`✗ Recibo #${dadosRecibo.numero_documento} sem data válida`);
        }
      }
    }
  }

  if (verbose) {
    console.log(`\n=== RESUMO ===`);
    console.log(`Total de novos recibos: ${processados}`);
    console.log(`Duplicatas encontradas: ${duplicatas}`);
    console.log(`Emails filtrados (origem diferente): ${filtrados}`);
    console.log(`Arquivos JSON salvos em: ${DATA_DIR}`);
  }

  return { sucesso: true, processados, duplicatas, filtrados };
}

// Se executado diretamente
if (import.meta.url === `file://${process.argv[1]}`) {
  coletarDados();
}
