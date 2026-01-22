import { Resend } from 'resend';
import fs from 'fs';
import path from 'path';

const resend = new Resend('re_7deBvTcQ_MeMU4droUAQvSvkWT2MHNETb');
const ORIGEM_EMAIL = 'faturamentoampapetro@tixpart.com.br';
const DATA_DIR = './dados_abastecimentos';

// Criar diretório se não existir
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// Função para extrair dados do HTML do recibo
function parseRecibo(html) {
  try {
    // Remove tags HTML e espaços em branco desnecessários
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
    // dataFiscal tem formato "22/01/2026 02:01:17"
    const dataParte = dataFiscal.split(' ')[0]; // "22/01/2026"
    const [dia, mes, ano] = dataParte.split('/');
    const mesAno = `${ano}-${mes.padStart(2, '0')}`;
    return path.join(DATA_DIR, `abastecimentos_${mesAno}.json`);
  } catch {
    return path.join(DATA_DIR, 'abastecimentos_sem_data.json');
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

async function processReceivedEmails() {
  console.log(`Processando emails de origem: ${ORIGEM_EMAIL}\n`);
  
  // 1. Listar os últimos 100 emails recebidos
  const { data: emailList, error: listError } = await resend.emails.receiving.list({ 
    limit: 100 
  });

  if (listError) {
    console.error('Erro ao listar emails:', listError);
    return;
  }

  let processados = 0;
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
          salvarDadosMes(nomeArquivo, dadosRecibo);
          console.log(`✓ Recibo #${dadosRecibo.numero_documento} salvo em ${path.basename(nomeArquivo)}`);
          processados++;
        } else {
          console.warn(`✗ Recibo #${dadosRecibo.numero_documento} sem data válida`);
        }
      }
    }
  }

  console.log(`\n=== RESUMO ===`);
  console.log(`Total de emails processados: ${processados}`);
  console.log(`Emails filtrados (origem diferente): ${filtrados}`);
  console.log(`Arquivos JSON salvos em: ${DATA_DIR}`);
}

processReceivedEmails();