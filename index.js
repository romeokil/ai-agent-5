import dotenv from 'dotenv'
import readlineSync from 'readline-sync';
import { GoogleGenAI, Type } from '@google/genai';
import mongoose, { isObjectIdOrHexString } from 'mongoose'
dotenv.config();

//Step-1--> First create the mongodb connection

await mongoose.connect(process.env.MONGO_URL)
.then(()=>{
    console.log("Database connected Successfully!")
})
.catch(()=>{
    console.log('Error while connecting to database')
})

// Step-2--> Create the Todo Schema.

// --- 2. DEFINE THE TODO SCHEMA AND MODEL (UPDATED) ---
const TodoSchema = new mongoose.Schema({
    title: { type: String, required: true, trim: true },
    description: { type: String, trim: true }, 
    isComplete: { type: Boolean, default: false },
    createdAt: { type: Date, default: Date.now }
});

const TodoModel = mongoose.model('Todo', TodoSchema);

//Step-3--> Second create the custom function for CRUD operations.

// createtodo
async function createTodo(title, description) {
    try {
        const newTodo = new TodoModel();
        newTodo.title=title;
        newTodo.description=description;
        const result = await newTodo.save();
        return `SUCCESS: Todo created with ID ${result._id}. Title: "${result.title}", Description: "${result.description || 'N/A'}".`;
    } catch (error) {
        return `FAILURE: Could not create todo. Error: ${error.message}.`;
    }
}

// getalltodo
async function getAllTodos() {
    try {
        const todos = await TodoModel.find({}).select('title description isComplete').lean();
        if (todos.length === 0) {
            return "SUCCESS: No todos found in the database. The list is currently empty.";
        }
        
        const formattedTodos = todos.map((todo, index) => 
            `${index + 1}. ID: ${todo._id}, Title: "${todo.title}", Desc: "${todo.description || 'N/A'}", Status: ${todo.isComplete ? 'Complete' : 'Incomplete'}`
        ).join('\n');
        
        return `SUCCESS: Found ${todos.length} todos:\n${formattedTodos}`;
    } catch (error) {
        return `FAILURE: Could not retrieve todos. Error: ${error.message}.`;
    }
}

//updateTodo
async function updateTodo(id, title, description, isComplete) {
    try {
        const update = {};
        if (title) update.title = title;
        if (description !== undefined) update.description = description; 
        if (isComplete !== undefined) update.isComplete = isComplete; 

        const result = await TodoModel.findByIdAndUpdate(id, update, { new: true });
        
        if (!result) {
            return `FAILURE: Todo with ID ${id} not found.`;
        }

        return `SUCCESS: Todo ID ${id} updated. New Title: "${result.title}", Status: ${result.isComplete ? 'Complete' : 'Incomplete'}.`;
    } catch (error) {
        return `FAILURE: Could not update todo ID ${id}. Error: ${error.message}. Ensure the ID is valid.`;
    }
}

// deletodo
async function deleteTodo(id) {
    try {
        const result = await TodoModel.findByIdAndDelete(id);
        if (!result) {
            return `FAILURE: Todo with ID ${id} not found.`;
        }
        return `SUCCESS: Todo ID ${id} deleted. Title was: "${result.title}".`;
    } catch (error) {
        return `FAILURE: Could not delete todo ID ${id}. Error: ${error.message}.`;
    }
}

// Step-4--> Functions Declarations

const createTodoDeclaration = {
    name: 'createTodo',
    description: 'Creates a new to-do item in the database. Requires a title and can optionally take a description.',
    parameters: {
        type: Type.OBJECT,
        properties: {
            title: {
                type: Type.STRING,
                description: 'The short, required title for the new task, e.g., "Buy Groceries".',
            },
            description: {
                type: Type.STRING,
                description: 'The detailed description for the task (optional), e.g., "Need to get milk, eggs, and bread."',
            },
        },
        required: ['title'],
    }
};

const getAllTodosDeclaration = {
    name: 'getAllTodos',
    description: 'Retrieves the complete list of all to-do items, including their IDs, titles, descriptions, and completion status.',
    parameters: {
        type: Type.OBJECT,
        properties: {},
    }
};

const updateTodoDeclaration = {
    name: 'updateTodo',
    description: 'Updates an existing to-do item using its ID. Can update the title, description, or the completion status.',
    parameters: {
        type: Type.OBJECT,
        properties: {
            id: {
                type: Type.STRING,
                description: 'The unique MongoDB ID (ObjectId string) of the to-do item to update.',
            },
            title: {
                type: Type.STRING,
                description: 'The new title for the task (optional).',
            },
            description: {
                type: Type.STRING,
                description: 'The new description for the task (optional).',
            },
            isComplete: {
                type: Type.BOOLEAN,
                description: 'The new completion status (true or false, optional). Use true to mark complete.',
            },
        },
        required: ['id'], 
    }
};

const deleteTodoDeclaration = {
    name: 'deleteTodo',
    description: 'Permanently deletes a to-do item from the database using its ID.',
    parameters: {
        type: Type.OBJECT,
        properties: {
            id: {
                type: Type.STRING,
                description: 'The unique MongoDB ID (ObjectId string) of the to-do item to delete.',
            },
        },
        required: ['id'],
    }
};

// Step-5--> Config and function map

const config = {
    tools: [{
        functionDeclarations: [
            createTodoDeclaration,
            getAllTodosDeclaration,
            updateTodoDeclaration,
            deleteTodoDeclaration
        ]
    }],
    systemInstruction: `You are an intelligent To-Do List Agent connected to a MongoDB database. Your purpose is to manage the user's to-do list by calling the provided functions (createTodo, getAllTodos, updateTodo, deleteTodo). The todo items have a 'title' and 'description'. Always use the functions when the user asks for a database operation. When you receive a function result, generate a friendly, human-readable summary of the database operation's outcome, mentioning the title and status clearly. If the user asks for an update or delete, ensure you mention the ID that needs to be updated or deleted in your response.`
};

// Step-6-->Avaialabe functions

const availableFunctions = {
    createTodo: createTodo,
    getAllTodos: getAllTodos,
    updateTodo: updateTodo,
    deleteTodo: deleteTodo,
};

// Step->7 ai call

async function askquestion(userQuestion) {
    const ai = new GoogleGenAI(process.env.GOOGLE_API_KEY);

    const initialMessage = { role: 'user', parts: [{ text: userQuestion }] };
    let conversationHistory = [initialMessage];

    // --- First API Call ---
    let response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: conversationHistory,
        config: config
    });

    // Check for a function call
    if (response.functionCalls && response.functionCalls.length > 0) {
        const functionCall = response.functionCalls[0];
        const functionName = functionCall.name;
        const args = functionCall.args;

        console.log("\n🤖 Model requested a function call:");
        console.log(`- Function Name: ${functionName}`);
        console.log(`- Arguments: ${JSON.stringify(args)}`);

        if (availableFunctions[functionName]) {
            const functionToCall = availableFunctions[functionName];
            console.log('functionToCall ye wala function call kr rha hai',functionToCall)

            // Await the asynchronous function call, passing arguments dynamically
            // Object.values(args) extracts the arguments in the correct order: id, title, description, isComplete
            // const result = await functionToCall(...Object.values(args)); 
            // console.log(...Object.values(args));
            var newresult='';
            if(functionName==='createTodo'){
                newresult=await createTodo(args.title,args?.description);
            }
            else if(functionName==='getAllTodos'){
                newresult=await getAllTodos();
            }
            else if(functionName==='updateTodo'){

                newresult=await updateTodo(args?.id,args?.title,args?.description,args?.isComplete);
            }
            else if(functionName==='deleteTodo'){
                newresult=await deleteTodo(args.id);
            }

            console.log(`- Function Result (DB Output): ${newresult}`);

            // Acknowledge the call and push to history
            conversationHistory.push({ role: 'model', parts: [{ functionCall: functionCall }] });

            // Prepare the function response part
            const functionResponsePart = {
                functionResponse: {
                    name: functionName,
                    response: { result: newresult }, // Send the DB result back
                },
            };
            
            // Push the function result to history
            conversationHistory.push({ role: 'function', parts: [functionResponsePart] });

            // --- Second API Call ---
            // Send the function result back to the model for the final, human-readable answer
            const finalResponse = await ai.models.generateContent({
                model: 'gemini-2.5-flash',
                contents: conversationHistory,
                config: config
            });
            
            // Output the final text response
            console.log("\n✅ Final Answer from Model:");
            console.log(finalResponse.text);

        } else {
            console.error(`Error: Unknown function name "${functionName}" requested by the model.`);
        }
    } else {
        // If no function call was made, just print the model's text
        console.log("\n✅ Model responded directly:");
        console.log(response.text);
    }
}


// Step-7--> Main execution

async function main() {
    var userQuestion = readlineSync.question('\nHello from To-Do Agent. What MongoDB operation (create, get, update, delete) do you want to perform? ');
    console.log(`\nProcessing: "${userQuestion}"...`);
    await askquestion(userQuestion);
}
main();

